"""Private local workspaces for the Windows launcher."""
import hashlib, json, secrets, sqlite3, threading, time, re, logging
from pathlib import Path
from contextlib import closing

home=Path(__file__).resolve().parent/'local-data'
guard=threading.RLock()
sessions={}
TTL=30*86400

def connect():
    home.mkdir(exist_ok=True)
    db=sqlite3.connect(home/'studio.sqlite')
    db.execute('PRAGMA secure_delete=ON')
    db.execute('CREATE TABLE IF NOT EXISTS users(name TEXT PRIMARY KEY,salt BLOB,key BLOB)')
    db.execute('CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY,owner TEXT,title TEXT,state TEXT,touched REAL,rev INT)')
    return db

def sweep():
    with guard,closing(connect()) as db,db:
        db.execute('DELETE FROM projects WHERE touched<=?',(time.time()-TTL,))
        db.commit()
        live={r[0] for r in db.execute('SELECT id FROM projects')}
        for p in home.glob('*.media'):
            if re.fullmatch('[0-9a-f]{32}',p.stem) and p.stem not in live:p.unlink(missing_ok=True)
        for token,(_,end) in list(sessions.items()):
            if end<=time.time():sessions.pop(token)

def cleanup():
    while True:
        try:sweep()
        except Exception:logging.exception('Cleanup failed. Will retry.')
        time.sleep(600)

def handle(h,size):
    action=h.path.split('/')[-1]
    def send(data):h.reply(json.dumps(data).encode(),'application/json')
    with guard,closing(connect()) as db,db:
        sweep()
        line=h.rfile.readline(min(size,2000000))
        if not line.endswith(b'\n'):raise ValueError('Project settings too large.')
        q=json.loads(line)
        if action in ('signup','login'):
            name=q['name'].lower().strip()
            password=q['password']
            if not re.fullmatch('[a-z0-9_-]{3,32}',name) or not 10<=len(password)<=128:
                raise ValueError('Use a 3–32 character username and a 10–128 character password.')
            row=db.execute('SELECT salt,key FROM users WHERE name=?',(name,)).fetchone()
            salt=row[0] if row else secrets.token_bytes(16)
            key=hashlib.pbkdf2_hmac('sha256',password.encode(),salt,600000)
            if action=='signup':
                if row:raise ValueError('Username unavailable.')
                db.execute('INSERT INTO users VALUES(?,?,?)',(name,salt,key))
                db.commit()
            elif not row or not secrets.compare_digest(row[1],key):raise ValueError('Incorrect username or password.')
            token=secrets.token_urlsafe(32)
            sessions[token]=(name,time.time()+86400)
            return send(dict(token=token,name=name))
        token=h.headers.get('Authorization')
        if token not in sessions:return h.reply(b'Session expired. Log in again.','text/plain',401)
        owner=sessions[token][0]
        if action=='logout':
            sessions.pop(token)
            return send({})
        if action=='list':
            return send([dict(id=i,title=t,expires=a+TTL,rev=r) for i,t,a,r in db.execute('SELECT id,title,touched,rev FROM projects WHERE owner=? ORDER BY touched DESC',(owner,))])
        pid=q.get('id')
        if action=='save' and not pid:
            remaining=size-len(line)
            if not 0<remaining<=2000000000:raise ValueError('Missing or oversized video.')
            pid=secrets.token_hex(16)
            with (home/(pid+'.media')).open('xb') as dst:
                while remaining:
                    block=h.rfile.read(min(1048576,remaining))
                    if not block:raise ValueError('Incomplete video')
                    dst.write(block)
                    remaining-=len(block)
            db.execute('INSERT INTO projects VALUES(?,?,?,?,?,0)',(pid,owner,'','{}',time.time()))
        row=db.execute('SELECT state,rev FROM projects WHERE owner=? AND id=?',(owner,pid)).fetchone()
        if not row:raise ValueError('Project unavailable or expired.')
        if action=='open':
            db.execute('UPDATE projects SET touched=? WHERE id=?',(time.time(),pid))
            db.commit()
            return send(dict(state=json.loads(row[0]),rev=row[1]))
        if action=='video':return h.reply(home/(pid+'.media'),'application/octet-stream')
        if row[1]!=q.get('rev',0):raise ValueError('Project changed in another tab. Save a copy or reload the list.')
        if action=='delete':
            db.execute('DELETE FROM projects WHERE id=?',(pid,))
            db.commit()
            sweep()
            return send({})
        if action=='save':
            db.execute('UPDATE projects SET title=?,state=?,touched=?,rev=rev+1 WHERE id=?',(q['state']['title'],json.dumps(q['state']),time.time(),pid))
            db.commit()
            return send(dict(id=pid,rev=row[1]+1))
        raise ValueError('Unknown action')
