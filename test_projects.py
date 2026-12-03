import io,json,tempfile
from pathlib import Path
import projects as p

def call(action,token='',media=b'',**q):
    body=json.dumps(q).encode()+b'\n'+media
    class H:
        headers={'Authorization':token}
        path='/workspace/'+action
        rfile=io.BytesIO(body)
        def reply(self,data,mime,status=200):
            assert status==200
            self.result=data.read_bytes() if isinstance(data,Path) else json.loads(data)
    h=H()
    p.handle(h,len(body))
    return h.result

if __name__=='__main__':
 with tempfile.TemporaryDirectory() as tmp:
    p.home=Path(tmp)
    creds=dict(name='tester',password='example-password')
    t=call('signup',**creds)['token']
    call('logout',t)
    t=call('login',**creds)['token']
    u=call('signup',name='other',password='another-password')['token']
    state=dict(title='Clip',words=[dict(t='Hello',focus=True)],motion='Fade')
    c=call('save',t,b'original',state=state)
    assert call('list',u)==[]
    try:call('video',u,**c)
    except ValueError:pass
    else:raise AssertionError('Cross-account access')
    assert call('video',t,**c)==b'original'
    assert call('open',t,**c)['state']==state
    c=call('save',t,state=state,**c)
    call('delete',t,**c)
    assert not list(p.home.glob('*.media'))
    call('save',t,b'test',state=state)
    with p.closing(p.connect()) as db,db:db.execute('UPDATE projects SET touched=touched-?',(p.TTL+1,))
    assert call('list',t)==[] and not list(p.home.glob('*.media'))
    print('Workspace tests passed')
