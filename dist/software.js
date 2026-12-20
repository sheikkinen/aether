import * as T from './vendor/three.module.js';
// Deterministic opaque triangle rasterizer. Three.js supplies scene graph, matrices,
// geometry and camera projection; the fallback performs z-buffered CPU rendering.
/** A skinned mesh's points as posed now, in the mesh's own frame. */
function skinnedPoints(mesh){const n=mesh.geometry.attributes.position.count,out=new Float32Array(n*3),v=new T.Vector3();for(let i=0;i<n;i++)mesh.getVertexPosition(i,v).toArray(out,i*3);return new T.BufferAttribute(out,3);}
export class SoftwareRenderer{
 constructor(canvas){this.canvas=canvas;this.ctx=canvas.getContext('2d',{alpha:false});if(!this.ctx)throw Error('Canvas 2D unavailable');this.clear=0x161e29;}
 setPixelRatio(){}
 setClearColor(c){this.clear=c;}
 setSize(w,h){if(this.canvas.width!==w)this.canvas.width=w;if(this.canvas.height!==h)this.canvas.height=h;}
 render(scene,camera){
  const w=this.canvas.width,h=this.canvas.height,ctx=this.ctx,img=ctx.createImageData(w,h),pixels=img.data,zbuf=new Float32Array(w*h);zbuf.fill(Infinity);
  const bg=this.clear;for(let i=0;i<pixels.length;i+=4){pixels[i]=(bg>>16)&255;pixels[i+1]=(bg>>8)&255;pixels[i+2]=bg&255;pixels[i+3]=255;}
  scene.updateMatrixWorld(true); camera.updateMatrixWorld(true);
  const view=camera.matrixWorldInverse, pv=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,view),depth=scene.overrideMaterial?.uniforms;
  const light=new T.Vector3(.5,.8,.65).normalize(),light2=new T.Vector3(-.6,.25,-.6).normalize(),normal=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),u=new T.Vector3(),v=new T.Vector3();
  const lineJobs=[];
  function shadeMesh(mesh){
   const geo=mesh.geometry, pos=mesh.isSkinnedMesh?skinnedPoints(mesh):geo.attributes.position;if(!pos)return;
   const mv=new T.Matrix4().multiplyMatrices(view,mesh.matrixWorld),mvp=new T.Matrix4().multiplyMatrices(pv,mesh.matrixWorld),normalMatrix=new T.Matrix3().getNormalMatrix(mesh.matrixWorld),p=new T.Vector4(),q=new T.Vector4(),coords=new Float32Array(pos.count*4);
   for(let i=0;i<pos.count;i++){p.set(pos.getX(i),pos.getY(i),pos.getZ(i),1);q.copy(p).applyMatrix4(mv);p.applyMatrix4(mvp);const j=i*4;coords[j]=(p.x/p.w+1)*w/2;coords[j+1]=(1-p.y/p.w)*h/2;coords[j+2]=p.z/p.w;coords[j+3]=-q.z;}
   if(mesh.isLineSegments){if(!depth)lineJobs.push({coords,color:'#394858'});return;}
   if(!mesh.isMesh)return;
   const index=geo.index, n=index?index.count:pos.count, material=mesh.material,color=material.color||new T.Color(0xffffff),rgb=color.clone().convertLinearToSRGB(),metal=material.metalness||0;
   for(let k=0;k<n;k+=3){const ia=index?index.getX(k):k,ib=index?index.getX(k+1):k+1,ic=index?index.getX(k+2):k+2;const A=ia*4,B=ib*4,C=ic*4;
    if(coords[A+3]<=0||coords[B+3]<=0||coords[C+3]<=0)continue;
    const ax=coords[A],ay=coords[A+1],bx=coords[B],by=coords[B+1],cx=coords[C],cy=coords[C+1];const area=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);if(Math.abs(area)<.00001)continue;
    const x0=Math.max(0,Math.floor(Math.min(ax,bx,cx))),x1=Math.min(w-1,Math.ceil(Math.max(ax,bx,cx))),y0=Math.max(0,Math.floor(Math.min(ay,by,cy))),y1=Math.min(h-1,Math.ceil(Math.max(ay,by,cy)));if(x1<x0||y1<y0)continue;
    a.fromBufferAttribute(pos,ia);b.fromBufferAttribute(pos,ib);c.fromBufferAttribute(pos,ic);normal.crossVectors(u.subVectors(b,a),v.subVectors(c,a)).applyMatrix3(normalMatrix).normalize();let l=.51+.46*Math.max(0,normal.dot(light))+.23*Math.max(0,normal.dot(light2));if(material.isMeshBasicMaterial)l=1;
    const cr=Math.min(255,rgb.r*255*l+metal*18),cg=Math.min(255,rgb.g*255*l+metal*18),cb=Math.min(255,rgb.b*255*l+metal*18);const inv=1/area,paint=material.userData?.paint,corners=[ia,ib,ic],weights=[0,0,0];
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const px=x+.5,py=y+.5,t=((bx-px)*(cy-py)-(by-py)*(cx-px))*inv,s=((cx-px)*(ay-py)-(cy-py)*(ax-px))*inv,r=1-t-s;if(t<-.00001||s<-.00001||r<-.00001)continue;const z=t*coords[A+2]+s*coords[B+2]+r*coords[C+2],i=y*w+x;if(z< -1||z>1||z>=zbuf[i])continue;zbuf[i]=z;const j=i*4;if(depth){const dd=camera.isPerspectiveCamera?1/(t/coords[A+3]+s/coords[B+3]+r/coords[C+3]):t*coords[A+3]+s*coords[B+3]+r*coords[C+3];const g=Math.round(255*T.MathUtils.clamp(1-(dd-depth.low.value)/(depth.high.value-depth.low.value),0,1));pixels[j]=pixels[j+1]=pixels[j+2]=g;}else if(paint){if(camera.isPerspectiveCamera){const pa=t/coords[A+3],pb=s/coords[B+3],pc=r/coords[C+3],all=pa+pb+pc;weights[0]=pa/all;weights[1]=pb/all;weights[2]=pc/all;}else{weights[0]=t;weights[1]=s;weights[2]=r;}paint(geo,corners,weights,pixels,j,mesh,camera,l);}else{pixels[j]=cr;pixels[j+1]=cg;pixels[j+2]=cb;}}
   }
  }
  scene.traverseVisible(o=>{if(o.isMesh||o.isLineSegments)shadeMesh(o)});
  // Grid segments are depth-tested against the opaque geometry.
  for(const {coords} of lineJobs){for(let i=0;i<coords.length;i+=8){if(coords[i+3]<=0||coords[i+7]<=0)continue;const dx=coords[i+4]-coords[i],dy=coords[i+5]-coords[i+1],steps=Math.min(3000,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))));for(let j=0;j<=steps;j++){const t=steps?j/steps:0,x=Math.round(coords[i]+dx*t),y=Math.round(coords[i+1]+dy*t);if(x<0||y<0||x>=w||y>=h)continue;const z=coords[i+2]*(1-t)+coords[i+6]*t,idx=y*w+x;if(z>=zbuf[idx]||z<-1||z>1)continue;pixels[idx*4]=47;pixels[idx*4+1]=59;pixels[idx*4+2]=76;}}}
  ctx.putImageData(img,0,0);
 }
}
