import { clamp, smoothstep, type Vec3 } from '../core/math';

/**
 * Daylight sky after Preetham et al. (analytic Rayleigh + Mie), with an added
 * night floor, dust tint and overcast blend. The TypeScript version feeds the
 * ambient light and fog colour; the GLSL twin below draws the dome.
 */
export interface SkyParams { sun: Vec3; turbidity: number; cloud: number; dust: number; fog: number; night: number; moon: Vec3 }

const BR = [5.804542996e-6, 1.3562911419e-5, 3.0265902468e-5] as const;
const MIE = [1.8399918514e14, 2.7798023919e14, 4.0790479543e14] as const;
const PI = Math.PI;

export function skyRadiance(d: Vec3, p: SkyParams, out: [number, number, number]): void {
  const y = Math.max(0.012, d.y), z = Math.acos(clamp(y, 0, 1));
  const inv = 1 / (Math.cos(z) + 0.15 * Math.pow(93.885 - (z * 180) / PI, -1.253));
  const sr = 8400 * inv, sm = 1250 * inv;
  const cosT = d.x * p.sun.x + y * p.sun.y + d.z * p.sun.z;
  const sunE = 1000 * Math.max(0, 1 - Math.exp(-((1.6110731557 - Math.acos(clamp(p.sun.y, -1, 1))) / 1.5)));
  const pr = (3 / (16 * PI)) * (1 + (cosT * 0.5 + 0.5) ** 2), g = 0.78, g2 = g * g;
  const pm = (1 / (4 * PI)) * ((1 - g2) / Math.pow(1 - 2 * g * cosT + g2, 1.5));
  const c = 0.2 * p.turbidity * 1e-17, low = Math.pow(clamp(1 - p.sun.y, 0, 1), 5);
  const overcast = smoothstep(0.35, 1, p.cloud);
  const day = clamp(sunE / 700, 0, 1);
  // Low sun warms a band along the horizon, strongest toward the sun.
  const w = Math.exp(-(((p.sun.y - 0.03) / 0.15) ** 2)) * Math.exp(-y * 4.5) * (0.3 + 0.7 * Math.pow(cosT * 0.5 + 0.5, 3)), dusk = [0.62 * w, 0.27 * w, 0.1 * w];
  for (let i = 0; i < 3; i++) {
    const br = BR[i]! * 1.6, bm = 0.434 * c * MIE[i]! * 0.005;
    const fex = Math.exp(-(br * sr + bm * sm)), ratio = (br * pr + bm * pm) / (br + bm);
    let l = Math.pow(sunE * ratio * (1 - fex), 1.5);
    l *= 1 + (Math.sqrt(sunE * ratio * fex) - 1) * low;
    let v = Math.pow(Math.max(0, (l + 0.1 * fex * day) * 0.04), 1 / 2.1) * 0.62;
    v = v * (1 - 0.5 * dusk[2]!) + dusk[i]!;
    v += [0.0055, 0.009, 0.018][i]! * p.night * (1 - 0.5 * y);
    const grey = [0.62, 0.66, 0.71][i]! * (0.03 * p.night * 0.2 + day * (0.5 + 0.45 * y));
    v += (grey - v) * overcast * 0.85;
    const haze = [0.56, 0.4, 0.235][i]! * day;
    v += (haze - v) * p.dust * Math.exp(-y * 1.7) * 0.9;
    const mist = [0.7, 0.74, 0.78][i]! * (day + 0.01 * p.night);
    v += (mist - v) * clamp(p.fog * Math.exp(-y * 0.8), 0, 1);
    out[i] = v;
  }
}

export const SKY_GLSL = /* glsl */ `
uniform vec3 uSun; uniform vec3 uMoon; uniform vec4 uSky; // turbidity, cloud, dust, fog
uniform vec4 uNight; // night, time, windX, windZ
uniform vec3 uGround; uniform vec3 uSunColor; uniform float uCloudSteps; uniform sampler2D tBank;
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1.0,0.0)),f.x),mix(h21(i+vec2(0.0,1.0)),h21(i+vec2(1.0,1.0)),f.x),f.y); }
float fbm(vec2 p){ float s=0.0,a=0.5; mat2 m=mat2(1.62,1.18,-1.18,1.62); for(int i=0;i<6;i++){ s+=a*vnoise(p); p=m*p; a*=0.5; } return s; }
vec3 skyBase(vec3 d){
  float y=max(0.012,d.y); float z=acos(clamp(y,0.0,1.0));
  float inv=1.0/(cos(z)+0.15*pow(93.885-degrees(z),-1.253));
  float cosT=dot(vec3(d.x,y,d.z),uSun);
  float sunE=1000.0*max(0.0,1.0-exp(-((1.6110731557-acos(clamp(uSun.y,-1.0,1.0)))/1.5)));
  float pr=0.0596831*(1.0+pow(cosT*0.5+0.5,2.0)); float g=0.78,g2=0.6084;
  float pm=0.0795775*((1.0-g2)/pow(1.0-2.0*g*cosT+g2,1.5));
  vec3 br=vec3(5.804542996e-6,1.3562911419e-5,3.0265902468e-5)*1.6;
  vec3 bm=0.434*0.2*uSky.x*vec3(1.8399918514e-3,2.7798023919e-3,4.0790479543e-3)*0.005;
  vec3 fex=exp(-(br*8400.0*inv+bm*1250.0*inv)); vec3 ratio=(br*pr+bm*pm)/(br+bm);
  vec3 l=pow(sunE*ratio*(1.0-fex),vec3(1.5));
  l*=mix(vec3(1.0),sqrt(sunE*ratio*fex),pow(clamp(1.0-uSun.y,0.0,1.0),5.0));
  float day=clamp(sunE/700.0,0.0,1.0);
  vec3 v=pow(max(vec3(0.0),(l+0.1*fex*day)*0.04),vec3(1.0/2.1))*0.62;
  float w=exp(-(uSun.y-0.03)*(uSun.y-0.03)/0.0225)*exp(-y*4.5)*(0.3+0.7*pow(cosT*0.5+0.5,3.0)); v=v*(1.0-0.05*w)+vec3(0.62,0.27,0.1)*w;
  v+=vec3(0.0055,0.009,0.018)*uNight.x*(1.0-0.5*y);
  float over=smoothstep(0.35,1.0,uSky.y);
  v=mix(v,vec3(0.62,0.66,0.71)*(0.006*uNight.x+day*(0.5+0.45*y)),over*0.85);
  return v;
}
vec3 veil(vec3 v,float y){
  float sunE=1000.0*max(0.0,1.0-exp(-((1.6110731557-acos(clamp(uSun.y,-1.0,1.0)))/1.5))); float day=clamp(sunE/700.0,0.0,1.0);
  v=mix(v,vec3(0.56,0.4,0.235)*day,uSky.z*exp(-y*1.7)*0.9);
  return mix(v,vec3(0.7,0.74,0.78)*(day+0.01*uNight.x),clamp(uSky.w*exp(-y*0.8),0.0,1.0));
}
// Heaped clouds that stand in a ring above the skyline: ray traced pictures, light in the colour and cover in the alpha. The sheet is two across and four down, lit from the left.
vec4 bank(vec3 d,float n,float low,float high,float seed,float drift){
  vec2 p=vec2(atan(d.x,d.z)/6.2831853*n+seed+drift,(d.y-low)/(high-low)); float id=mod(floor(p.x),n); float mid=(floor(p.x)+0.5-seed-drift)/n*6.2831853; float side=uSun.x*cos(mid)-uSun.z*sin(mid); float r=h21(vec2(id,seed+2.3)); float s=h21(vec2(id+5.1,seed));
  if(r>uSky.y*1.2+0.42) return vec4(0.0); float big=0.62+0.38*s; vec2 q=vec2((fract(p.x)-0.5)/big+0.5,(p.y-0.14*r)/(big*0.95)); if(q.x<0.0||q.x>1.0||q.y<0.0||q.y>1.0) return vec4(0.0);
  if(side>0.0) q.x=1.0-q.x; float cell=floor(h21(vec2(id,seed+9.7))*7.99); return textureLod(tBank,vec2((mod(cell,2.0)+q.x)*0.5,(3.0-floor(cell*0.5)+q.y)*0.25),0.6);
}
vec3 fullSky(vec3 d){
  float y=max(d.y,0.0); vec3 c=skyBase(d); float cosT=dot(d,uSun);
  float disc=smoothstep(0.99994,0.99998,cosT); float glow=pow(max(cosT,0.0),900.0)*0.6+pow(max(cosT,0.0),90.0)*0.05;
  vec3 sunLight=uSunColor*(disc*22.0+glow*2.0);
  if(uNight.x>0.02){
    vec2 q=d.xz/(1.0+d.y)*105.0; vec2 id=floor(q); float s=h21(id); vec2 o=vec2(h21(id+7.1),h21(id+3.7))*0.7+0.15;
    float star=(1.0-smoothstep(0.0,0.17,length(fract(q)-o)))*step(0.9,s)*(0.12+1.1*pow(h21(id+1.3),6.0));
    float band=(1.0-smoothstep(0.0,0.45,abs(dot(d,normalize(vec3(0.6,0.35,-0.7))))))*fbm(d.xz*5.0+3.0);
    c+=(vec3(0.75,0.85,1.0)*star*0.55+vec3(0.012,0.012,0.017)*band)*uNight.x*smoothstep(0.0,0.25,d.y)*(1.0-uSky.y);
    float md=dot(d,uMoon); float mdisc=smoothstep(0.99988,0.99991,md);
    c+=(vec3(0.95,0.93,0.86)*mdisc*(0.75+0.35*vnoise(d.xy*420.0))*1.4+vec3(0.2,0.24,0.32)*pow(max(md,0.0),420.0)*0.22)*uNight.x;
  }
  // Two cloud decks: cumulus with a cheap self-shadow, and thin high cirrus.
  if(d.y>0.015){
    vec2 w=uNight.zw*uNight.y*0.00006; vec2 p=d.xz/(d.y+0.09);
    float ci=smoothstep(0.42,0.95,fbm(p*vec2(0.55,1.5)+w*2.0+11.0))*0.4*smoothstep(0.05,0.5,uSky.y+0.15);
    c=mix(c,c*0.5+uSunColor*0.16+vec3(0.2)*max(uSun.y,0.0),ci*smoothstep(0.03,0.3,d.y));
    vec2 q=p*0.85+w*6.0; float base=fbm(q); float cover=mix(0.68,0.26,uSky.y);
    float dens=smoothstep(cover,cover+0.26,base);
    if(dens>0.001){
      vec2 toSun=normalize(uSun.xz+vec2(0.001))*0.11; float shade=0.0;
      for(int i=1;i<=3;i++){ if(float(i)>uCloudSteps) break; shade+=smoothstep(cover,cover+0.3,fbm(q+toSun*float(i))); }
      shade=exp(-shade*0.75-dens*0.5);
      float day=clamp(uSun.y*4.0+0.25,0.0,1.0);
      vec3 amb=skyBase(vec3(0.0,1.0,0.0))*0.55+vec3(0.26,0.27,0.29)*day*(1.0-0.35*uSky.y);
      vec3 lit=amb+uSunColor*shade*(0.55+0.9*pow(max(cosT,0.0),6.0))*(1.0-0.75*smoothstep(0.6,1.0,uSky.y));
      sunLight*=1.0-dens*0.96;
      c=mix(c,lit,dens*smoothstep(0.015,0.16,d.y)*0.96);
    }
  }
  if(d.y>0.0&&d.y<0.55&&uSky.y<0.92){
    float day=clamp(uSun.y*4.0+0.25,0.0,1.0); float go=uNight.y*0.00025; vec3 amb=skyBase(vec3(0.0,1.0,0.0))*0.6+vec3(0.24,0.26,0.29)*day;
    for(int i=0;i<2;i++){ vec4 b=i==0?bank(d,13.0,0.02,0.19,0.37,go):bank(d,7.0,0.17,0.52,0.81,go*1.7); float k=b.a*(i==0?0.8:0.92)*(1.0-smoothstep(0.75,0.92,uSky.y)); vec3 lit=amb*(0.62+0.4*b.r)+uSunColor*b.r*b.r*(0.62+0.7*pow(max(cosT,0.0),6.0)); lit=mix(lit,c,i==0?0.35:0.12); c=mix(c,lit,k); sunLight*=1.0-k*0.97; }
  }
  c=veil(c+sunLight*(1.0-uSky.w)*(1.0-uSky.z*0.7),y);
  return c;
}
`;
