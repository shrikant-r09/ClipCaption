import io, shutil, projects
import base64, json, math, os, subprocess, tempfile, threading, webbrowser
from pathlib import Path
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler

ROOT = Path(__file__).resolve().parent
URL = 'http://127.0.0.1:8765'
preview_lock = threading.Lock()
lock = threading.Lock()
assets = {'/intro.mp4': ('intro.mp4','video/mp4'), '/': ('index.html','text/html'), '/app.js': ('app.js','text/javascript')}

def ff(folder,*args):
    r = subprocess.run(['ffmpeg','-nostdin','-v','error','-protocol_whitelist','file','-format_whitelist','mov,matroska,webm','-i','source',*args],cwd=folder,capture_output=True,timeout=1800)
    if r.returncode:
        raise ValueError(r.stderr.decode(errors='replace')[:350])
    return r.stdout

def transcribe(folder,options,duration):
    from speech import recognize
    pcm = ff(folder,'-map','0:a:0','-af','aresample=async=1:first_pts=0','-t',str(duration),'-ac','1','-ar','16000','-f','f32le','-')
    return recognize(pcm,options,duration)

def render(folder,frames,duration,top=0,original=False):
    top=max(0,min(1440,int(top)))
    lines=[]
    for i,(count,png) in enumerate(frames):
        if not isinstance(count,int) or count<1: raise ValueError('Invalid frame count')
        (folder/f'{i}.png').write_bytes(base64.b64decode(png,validate=True))
        lines.extend([f'file {i}.png','option framerate 30',f'duration {count/30:.9f}'])
    (folder/'frames.txt').write_text('\n'.join(lines))
    graph=f'[0:v:0]fps=30,scale=1080:1920:force_original_aspect_ratio=decrease:force_divisible_by=2:reset_sar=1,pad=1080:1920:(ow-iw)/2:(oh-ih)/2[v];[v][1:v]overlay=0:{top}[out]'
    audio=['-c:a','aac','-b:a','192k']
    timing=['-t',str(duration)]
    if original:
        streams=probe(folder)['streams']
        v=next(s for s in streams if s['codec_type']=='video')
        w,h=v['width'],v['height']
        if any(abs(round(d.get('rotation',0)))%180==90 for d in v.get('side_data_list',[])):w,h=h,w
        if v.get('color_transfer') in ('smpte2084','arib-std-b67'):
            raise ValueError('HDR source detected. Convert to SDR before export to avoid incorrect colours.')
        scale=min(w/1080,h/1920)
        cw,ch=[max(2,2*round(x*scale/2)) for x in (1080,480)]
        y=round((h-1920*scale)/2+top*scale)
        graph=f'[0:v:0]pad=ceil(iw/2)*2:ceil(ih/2)*2[v];[1:v]scale={cw}:{ch}:flags=lanczos[c];[v][c]overlay=(W-w)/2:{y}:eof_action=repeat[out]'
        timing=['-fps_mode','passthrough','-enc_time_base:v','demux','-t','91']
        if next((s['codec_name'] for s in streams if s['codec_type']=='audio'),None)=='aac':audio=['-c:a','copy']
    ff(folder,'-f','concat','-safe','0','-i','frames.txt','-filter_complex',graph,
       '-map','[out]','-map','0:a:0?',*timing,*audio,'-c:v','libx264','-preset','veryfast','-crf','16' if original else '18','-pix_fmt','yuv420p','-movflags','+faststart','out.mp4')
    return folder/'out.mp4'

def probe(folder):
    info=json.loads(subprocess.check_output(['ffprobe','-v','error','-protocol_whitelist','file','-format_whitelist','mov,matroska,webm','-show_streams','-show_format','-of','json','source'],cwd=folder,timeout=30))
    if float(info['format'].get('duration',0))>90.1:raise ValueError('Choose a clip up to 90 seconds.')
    return info

def execute(path,stream,size,reply):
    with (preview_lock if path=='/preview' else lock),tempfile.TemporaryDirectory() as tmp:
        folder=Path(tmp)
        header=stream.readline(min(size,350_000_000))
        options=json.loads(header)
        remaining=size-len(header)
        del header
        duration=float(options['duration'])
        if not 0<duration<=90: raise ValueError('Choose a clip up to 90 seconds.')
        with (folder/'source').open('wb') as dest:
            while remaining:
                chunk=stream.read(min(remaining,1024*1024))
                if not chunk:raise ValueError('Incomplete video')
                dest.write(chunk)
                remaining-=len(chunk)
        if path=='/preview':
            probe(folder)
            ff(folder,'-map','0:v:0','-map','0:a:0?','-t','91','-vf','fps=24,scale=480:720:flags=fast_bilinear:force_original_aspect_ratio=decrease:force_divisible_by=2:reset_sar=1','-pix_fmt','yuv420p','-c:v','libx264','-preset','ultrafast','-g','24','-c:a','aac','proxy.mp4')
            return reply(folder/'proxy.mp4','video/mp4')
        if path=='/draft':
            return reply(json.dumps(transcribe(folder,options,duration)).encode(),'application/json')
        return reply(render(folder,options['frames'],duration,options.get('top',0),path=='/source-export'),'video/mp4')

def process(path,data):
    return execute(path,io.BytesIO(data),len(data),lambda d,m:(d.read_bytes() if isinstance(d,Path) else d,m))

class Handler(BaseHTTPRequestHandler):
    def reply(self,data,mime,status=200):
        self.send_response(status)
        self.send_header('Content-Type',mime)
        self.send_header('Content-Length',str(data.stat().st_size if isinstance(data,Path) else len(data)))
        self.end_headers()
        if isinstance(data,Path):
            with data.open("rb") as f:shutil.copyfileobj(f,self.wfile,1024*1024)
        else:self.wfile.write(data)
    def do_GET(self):
        if self.path not in assets: return self.send_error(404)
        name,mime=assets[self.path]
        self.reply((ROOT/name).read_bytes(),mime)
    def do_POST(self):
        if self.headers.get('Origin')!=URL or not self.path.startswith("/workspace/") and self.path not in ('/draft','/render','/animate','/source-export','/preview'): return self.send_error(403)
        size=int(self.headers.get('Content-Length',0))
        if not 0<size<=2_350_000_000: return self.send_error(413)
        try:
            if self.path.startswith("/workspace/"):projects.handle(self,size)
            else:execute(self.path,self.rfile,size,self.reply)
        except Exception as e: self.reply(str(e).encode(),'text/plain',400)

if __name__=='__main__':
    server=ThreadingHTTPServer(('127.0.0.1',8765),Handler)
    threading.Thread(target=projects.cleanup,daemon=True).start()
    print(URL,flush=True)
    if not os.getenv('CC_TEST'): webbrowser.open(URL)
    server.serve_forever()

