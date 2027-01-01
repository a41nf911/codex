import numpy as np, sys
def load(f):
    L=open(f).read().split('\n'); J=[];st=[];i=0;ch=0
    while i<len(L):
        s=L[i].split()
        if not s: i+=1; continue
        if s[0] in('ROOT','JOINT'): J.append(dict(n=s[1],p=st[-1] if st else -1,o=None,c=None)); cur=len(J)-1
        elif s[0]=='End': J.append(dict(n=J[st[-1]]['n']+'_end',p=st[-1],o=None,c=(ch,[]))); cur=len(J)-1
        elif s[0]=='{': st.append(cur)
        elif s[0]=='}': st.pop()
        elif s[0]=='OFFSET': J[cur]['o']=np.array(s[1:4],float)
        elif s[0]=='CHANNELS': J[cur]['c']=(ch,s[2:]); ch+=int(s[1])
        elif s[0]=='Frames:': n=int(s[1])
        elif s[0]=='Frame': dt=float(s[2]); M=np.array([list(map(float,l.split())) for l in L[i+1:i+1+n]]); break
        i+=1
    return J,M,dt
def R(a,d):
    d=np.radians(d);c,s=np.cos(d),np.sin(d)
    return np.array({'X':[[1,0,0],[0,c,-s],[0,s,c]],'Y':[[c,0,s],[0,1,0],[-s,0,c]],'Z':[[c,-s,0],[s,c,0],[0,0,1]]}[a])
def fk(J,M):
    out=[]
    for f in M:
        G=[]
        for j in J:
            r=np.eye(3); t=j['o'].copy(); o,c=j['c']
            for k,n in enumerate(c):
                if n.endswith('position'): t[('XYZ').index(n[0])]+=f[o+k]
                else: r=r@R(n[0],f[o+k])
            if j['p']<0: G.append((r,t))
            else: pr,pt=G[j['p']]; G.append((pr@r,pt+pr@t))
        out.append(G)
    return out
if __name__=='__main__':
    for f in sys.argv[1:]:
        try: J,M,dt=load(f)
        except Exception as e: print(f,'bad',e); continue
        G=fk(J,M[1::4]); h=np.array([g[0][1] for g in G]); u=G[0][[j['n'] for j in J].index('LeftFoot')][1]; leg=sum(np.linalg.norm(J[[j['n'] for j in J].index(n)]['o']) for n in('LeftLeg','LeftFoot'))
        d=np.linalg.norm(np.diff(h[:,[0,2]],axis=0),axis=1).sum()/(len(h)*dt*4); print(f,len(M),round(dt,4),'leg',round(leg,2),'speed legs/s',round(d/leg,2), 'm/s',round(d/leg*.86,2))
    print([j['n'] for j in J])
