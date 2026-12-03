from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import FileResponse, Response
from starlette.concurrency import run_in_threadpool
from server import ROOT, URL, assets, process

app = FastAPI()

@app.get('/{name:path}')
def asset(name:str):
    if '/'+name not in assets: raise HTTPException(404)
    path,mime = assets['/'+name]
    return FileResponse(ROOT/path, media_type=mime)

@app.post('/{action}')
async def execute(action:str, request:Request):
    if action not in ('draft','render','animate','source-export','preview') or request.headers.get('origin')!=URL:
        raise HTTPException(403)
    if not 0<int(request.headers.get('content-length','0'))<=2350000000:
        raise HTTPException(413)
    try:
        import tempfile,shutil
        from server import execute as job, Path
        from starlette.background import BackgroundTask
        def respond(data,mime):
            if not isinstance(data,Path): return Response(data,media_type=mime)
            folder=Path(tempfile.mkdtemp())
            target=folder/data.name
            shutil.move(data,target)
            return FileResponse(target,media_type=mime,background=BackgroundTask(shutil.rmtree,folder))
        with tempfile.TemporaryFile() as stream:
            async for chunk in request.stream():stream.write(chunk)
            size=stream.tell()
            stream.seek(0)
            return await run_in_threadpool(job,'/'+action,stream,size,respond)
    except Exception as error:
        raise HTTPException(400,str(error))
