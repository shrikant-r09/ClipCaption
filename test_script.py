import sys
if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python test_script.py path-to-8-second-clip.mp4")
    import server as s
    for script in ['Welcome to the caption studio. Click any word to change it. Then watch the highlight follow your voice.', 'Welcome to my NEW studio! Click any word to change it. Then watch the highlight follow your voice.', 'मेरा Brand, मेरी कहानी!']:
     r=s.json.loads(s.process('/draft',s.json.dumps(dict(duration=8,script=script)).encode()+b'\n'+s.Path(sys.argv[1]).read_bytes())[0])
     w=r['words']
     assert [v['t'] for v in w]==script.split()
     assert all(0<=v['a']<v['b']<=8 and (not i or w[i-1]['b']<=v['a']) for i,v in enumerate(w))
     print(r['matched'],len(w),sum(v['review'] for v in w))
