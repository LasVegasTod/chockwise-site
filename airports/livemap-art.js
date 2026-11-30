(function(){
var f=document.querySelector('figure.lm');if(!f||!window.L)return;
var box=f.querySelector('.lm-box');
Promise.all([f.dataset.map,f.dataset.art].map(function(u){return fetch(u).then(function(r){if(!r.ok)throw r.status;return r.json();});})).then(function(a){a[0].art=a[1];draw(a[0]);}).catch(function(){});
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
var DEMO='https://app.chockwise.com/demo';
function draw(D){
  var touch=window.matchMedia&&matchMedia('(pointer:coarse)').matches;
  var el=document.createElement('div');el.className='lm-map';box.appendChild(el);
  var map=L.map(el,{zoomSnap:0.25,zoomDelta:0.5,scrollWheelZoom:false,dragging:!touch,tap:false,attributionControl:true,
    zoomControl:true,preferCanvas:true,maxZoom:19});f._lm=map;
  map.attributionControl.setPrefix(false).addAttribution('Map &copy; OpenStreetMap contributors · Flight data: FlightAware');
  var R=L.canvas({padding:0.5});
  var A=D.art||{runways:[],parking:[]};
  function poly(r,c,o){return L.polygon(r,Object.assign({renderer:R,fillColor:c,fillOpacity:1,stroke:false,interactive:false},o||{})).addTo(map);}
  function pline(p,c,o){return L.polyline(p,Object.assign({renderer:R,color:c,weight:2,lineCap:'butt',lineJoin:'round',interactive:false},o||{})).addTo(map);}
  // aprons: concrete
  D.areas.forEach(function(a){if(a[0]==='a')poly(a[1],'#ddd6c5',{stroke:true,color:'#c8bea7',weight:1});});
  D.areas.forEach(function(a){if(a[0]==='w')poly(a[1],'#a9adb2');});
  // taxiways: a darker edge, the pavement, a yellow centre line
  var taxi=D.lines.filter(function(l){return l[0]==='w';}).map(function(l){return l[1];});
  var edge=taxi.map(function(p){return pline(p,'#8e9399');}),pave=taxi.map(function(p){return pline(p,'#adb1b6');});
  var yel=taxi.map(function(p){return pline(p,'#e7b416',{weight:1.2});});
  // runways: asphalt and their white markings, numbers at each end
  A.runways.forEach(function(r){poly(r.b,'#54585e');});
  A.runways.forEach(function(r){r.m.forEach(function(m){poly(m,'#f5f4ef');});});
  var rwn=[];A.runways.forEach(function(r){r.n.forEach(function(n){
    rwn.push(L.marker([n[1],n[2]],{icon:L.divIcon({className:'lm-rw',html:'<span style="transform:rotate('+n[3]+'deg)">'+esc(n[0])+'</span>',
      iconSize:[0,0]}),interactive:false,keyboard:false}).addTo(map));});});
  // OpenStreetMap's parking lead-in lines
  var park=A.parking.map(function(p){return pline(p,'#e7b416',{weight:1.5});});
  // hold-short bars and stop bars (yellow), shown from close in
  // a box in metres round a point: along a0..a1 the way h points, across c0..c1 to its right
  function mbox(lat,lon,h,a0,a1,c0,c1){var k=Math.cos(lat*Math.PI/180),r=h*Math.PI/180,ux=Math.sin(r),uy=Math.cos(r);
    return [[a0,c0],[a1,c0],[a1,c1],[a0,c1]].map(function(q){var e=ux*q[0]+uy*q[1],n=uy*q[0]-ux*q[1];return [lat+n/110540,lon+e/(111320*k)];});}
  var hold=[];(A.holds||[]).forEach(function(H){var W=11;
    [[0.6,0],[1.8,0],[-0.6,1],[-1.8,1]].forEach(function(o){
      if(!o[1]){hold.push(poly(mbox(H[0],H[1],H[2],o[0]-0.35,o[0]+0.35,-W,W),'#e7b416',{fillOpacity:0}));return;}
      for(var c=-W;c<W;c+=3.6)hold.push(poly(mbox(H[0],H[1],H[2],o[0]-0.35,o[0]+0.35,c,Math.min(c+2.4,W)),'#e7b416',{fillOpacity:0}));});});
  var bars=(A.bars||[]).map(function(B){return poly(mbox(B[0],B[1],B[2],-0.4,0.4,-2.5,2.5),'#e7b416',{fillOpacity:0});});
  // taxiway names: yellow letters on black, like the signs
  var tw=(A.names||[]).map(function(n){return L.marker([n[1],n[2]],{icon:L.divIcon({className:'lm-tw',html:'<span>'+esc(n[0])+'</span>',
    iconSize:[0,0]}),interactive:false,keyboard:false}).addTo(map);});
  // terminals: a soft shadow as long as the building is tall, then a light roof with a pale rim
  var T=(A.terminals&&A.terminals.length)?A.terminals:D.areas.filter(function(a){return a[0]==='T';}).map(function(a){return [12,a[1]];});
  var sh=function(r,d){var k=Math.cos(r[0][0]*Math.PI/180);return r.map(function(p){return [p[0]-d/110540,p[1]+d/(111320*k)];});};
  T.forEach(function(t){[1,0.75,0.5].forEach(function(f){poly(sh(t[1],t[0]*0.8*f),'#2f3a48',{fillOpacity:0.09});});});
  var RF=A.roofs,roofd=[];
  if(RF&&RF.length===T.length){
    // our own roofs (ROOF_AIRPORTS), seen a little from the south: the walls facing the viewer drop below the roof edge,
    // with a band of glass; on the roof a parapet, raised plant rooms with their own walls and shadows, solar arrays,
    // skylights, air-handling units and vents, the smaller things shown only from close in
    var later=function(z,l){roofd.push([z,l]);return l;};
    var south=function(pt,d){return [pt[0]-d/110540,pt[1]];};
    function walls(r,d,glass,base){var k=Math.cos(r[0][0]*Math.PI/180),a2=0;
      for(var i=0;i<r.length;i++){var p=r[i],q=r[(i+1)%r.length];a2+=(q[1]-p[1])*(q[0]+p[0]);}
      var cw=a2>0;   // the ring runs clockwise
      for(var i=0;i<r.length;i++){var p=r[i],q=r[(i+1)%r.length];if(p[0]===q[0]&&p[1]===q[1])continue;
        var ex=(q[1]-p[1])*111320*k,ny=(q[0]-p[0])*110540,L0=Math.sqrt(ex*ex+ny*ny),ox=(cw?-ny:ny)/L0,oy=(cw?ex:-ex)/L0;
        if(oy>-0.05)continue;   // only walls facing south are seen
        var lit=Math.max(0,Math.min(1,0.55-0.45*ox)),b=base||[150,144,132],wc='rgb('+Math.round(b[0]+55*lit)+','+Math.round(b[1]+52*lit)+','+Math.round(b[2]+48*lit)+')';
        poly([p,q,south(q,d),south(p,d)],wc,{stroke:true,color:wc,weight:0.6});
        if(!glass)continue;
        poly([south(p,d*0.22),south(q,d*0.22),south(q,d*0.78),south(p,d*0.78)],'#3f9a98',{fillOpacity:0.95});
        pline([south(p,d*0.24),south(q,d*0.24)],'#a5e3dc',{weight:1.2,opacity:0.9});
        for(var m=6;m<L0-1;m+=6){var f=m/L0,mp=[p[0]+(q[0]-p[0])*f,p[1]+(q[1]-p[1])*f];   // mullions
          later(17,pline([south(mp,d*0.22),south(mp,d*0.78)],'#2b6e6b',{weight:0.7}));}}}
    function rbox(b,a0,a1,c0,c1,c,o){return poly(mbox(b[0],b[1],b[2],a0,a1,c0,c1),c,o);}
    T.forEach(function(t){walls(t[1],t[0]*0.8,true);});
    T.forEach(function(t,i){var R0=RF[i];poly(t[1],R0.c,{stroke:true,color:'#8f8676',weight:1.2});
      poly(t[1],R0.c,{fillOpacity:0,stroke:true,color:'#ffffff',weight:4,opacity:0.8});poly(t[1],R0.c,{fillOpacity:0,stroke:true,color:'#a59a84',weight:0.8});
      (R0.a||[]).forEach(function(b){var A=b[3],C=b[4];
        later(16,rbox(b,-A/2,A/2,-C/2,C/2,'#22365a',{stroke:true,color:'#c9d3df',weight:0.8}));
        for(var j=1;j<b[6];j++){var x=-A/2+j*A/b[6],q=mbox(b[0],b[1],b[2],x,x,-C/2,C/2);later(16.5,pline([q[0],q[3]],'#6c8cb4',{weight:0.6}));}
        for(var j=1;j<b[5];j++){var y=-C/2+j*C/b[5],q=mbox(b[0],b[1],b[2],-A/2,A/2,y,y);later(16.5,pline([q[0],q[1]],'#6c8cb4',{weight:0.6}));}});
      (R0.b||[]).forEach(function(r){var k=Math.cos(r[0][0]*Math.PI/180);   // the raised band down the spine
        poly(r.map(function(q){return [q[0]-1.4/110540,q[1]+1.4/(111320*k)];}),'#2f3a48',{fillOpacity:0.13});
        poly(r,'#f7f6f2',{stroke:true,color:'#b9b2a4',weight:0.8});});
      (R0.p||[]).forEach(function(b){var A=b[3],C=b[4],h=b[5],k=Math.cos(b[0]*Math.PI/180),r=mbox(b[0],b[1],b[2],-A/2,A/2,-C/2,C/2);
        later(15.5,poly(r.map(function(q){return [q[0]-h*0.7/110540,q[1]+h*0.7/(111320*k)];}),'#2f3a48',{fillOpacity:0.18}));
        walls(r,h*0.8,false,[160,154,142]);
        later(15.5,poly(r,'#f6f4ef',{stroke:true,color:'#988f7d',weight:0.9}));
        later(16.5,rbox(b,-A/2+1.5,-A/2+4.5,-C/2+1.5,C/2-1.5,'#c9ccd0',{stroke:true,color:'#8a8f96',weight:0.6}));});
      (R0.u||[]).forEach(function(b){var k=Math.cos(b[0]*Math.PI/180),A=b[3],C=b[4];
        later(16.5,poly(mbox(b[0]-1/110540,b[1]+1/(111320*k),b[2],-A/2,A/2,-C/2,C/2),'#2f3a48',{fillOpacity:0.22}));
        later(16.5,rbox(b,-A/2,A/2,-C/2,C/2,'#cfd2d5',{stroke:true,color:'#7f858c',weight:0.6}));
        later(17,rbox(b,-A/2+0.4,A/2-0.4,-C/2+0.4,C/2-0.4,'#e3e5e7'));
        if(A>3.5)later(17,L.circle([b[0],b[1]],{renderer:R,radius:Math.min(A,C)*0.3,stroke:true,color:'#6b7178',weight:0.6,fillColor:'#8d939a',fillOpacity:1,interactive:false}).addTo(map));});});
  }else{
  T.forEach(function(t){poly(t[1],'#f4f1e9',{stroke:true,color:'#b5ab97',weight:1.2});poly(t[1],'#f4f1e9',{fillOpacity:0,stroke:true,color:'#ffffff',weight:3,opacity:0.55});
    poly(t[1],'#f4f1e9',{fillOpacity:0,stroke:true,color:'#a59a84',weight:0.8});});
  }
  var NUM_M=24;   // a runway number's height in metres (painted ones are 18 m; a little bigger reads better)
  function widths(){var z=map.getZoom(),c=map.getCenter(),m=40075016*Math.cos(c.lat*Math.PI/180)/Math.pow(2,z+8);
    edge.forEach(function(l){l.setStyle({weight:Math.max(1.5,26/m)});});
    pave.forEach(function(l){l.setStyle({weight:Math.max(1,22/m)});});
    yel.forEach(function(l){l.setStyle({opacity:z>=15.5?1:0,weight:Math.max(0.8,0.6/m)});});
    park.forEach(function(l){l.setStyle({opacity:z>=16?0.95:0,weight:Math.max(1,0.5/m)});});
    roofd.forEach(function(r){var l=r[1],o=l.options,on=z>=r[0];if(o.fo===undefined){o.fo=o.fillOpacity;o.so=o.opacity;}l.setStyle({opacity:on?o.so:0,fillOpacity:on?o.fo:0});});
    hold.forEach(function(l){l.setStyle({fillOpacity:z>=15.5?1:0});});bars.forEach(function(l){l.setStyle({fillOpacity:z>=16.5?1:0});});
    tw.forEach(function(mk){var e=mk.getElement();if(e)e.style.display=z>=16.25?'':'none';});
    var px=NUM_M/m;rwn.forEach(function(mk){var e=mk.getElement();if(e){e.style.fontSize=px+'px';e.style.display=px<7?'none':'';}});}

  var names={};D.key.forEach(function(k){if(k[0])names[k[0]]=k[1];});
  var bounds=L.latLngBounds([]),nums=[],shapes=[];
  var narrow=el.clientWidth<640,under=document.createElement('div');under.className='lm-under';under.hidden=true;
  box.parentNode.insertBefore(under,box.nextSibling);
  function w(){return map.getZoom()>=16?1.5:0.6;}
  D.gates.forEach(function(g){g.o=g.o*0.45;
    var shape=L.polygon(g.r,{renderer:R,fillColor:g.f,fillOpacity:g.o,color:g.s,weight:1.5,dashArray:g.d?'4 3':null});
    var who=g.a?esc(names[g.a]||g.a)+': ':'';
    var tip='<div class="lm-tip"><b>Gate '+esc(g.g)+'</b><br>'+who+esc(g.u)+'</div>';
    if(!touch)shape.bindTooltip(tip,{sticky:true,direction:'top',opacity:1});
    // a click (or tap) on a gate: what it is, and where the rest of its numbers are. A card over the map on wide
    // screens; under the map on narrow ones, where the card would not fit inside it
    function card(){var d=document.createElement('div');d.className='lm-pop';
      d.innerHTML='<b>Gate '+esc(g.g)+'</b><div>'+who+esc(g.u)+'</div><p>Planes turned, seats and this gate\u2019s whole day, '+
        'hour by hour, are in Chockwise for airlines and airports.</p><a class="lm-req" href="/#contact">Request access</a>'+
        '<a class="lm-demo" href="'+DEMO+'">See the live demo</a>';
      d.querySelector('.lm-req').addEventListener('click',function(){try{if(window.gtag)gtag('event','livemap_request_access',{airport:D.code,gate:g.g});}catch(e){}});
      return d;}
    if(!narrow){shape.bindPopup(card,{maxWidth:250,minWidth:200,autoPanPadding:[14,14]});
      shape.on('popupopen',function(){shape.closeTooltip();});}
    else shape.on('click',function(){under.innerHTML='';var x=document.createElement('button');x.type='button';x.className='lm-x';
      x.setAttribute('aria-label','Close');x.textContent='\u00d7';x.onclick=function(){under.hidden=true;};
      under.appendChild(x);under.appendChild(card());under.hidden=false;});
    shape.on('mouseover',function(){shape.setStyle({weight:3,fillOpacity:Math.min(1,g.o+0.25)});});
    shape.on('mouseout',function(){shape.setStyle({weight:w(),fillOpacity:g.o});});shapes.push(shape);
    shape.addTo(map);bounds.extend(shape.getBounds());
    nums.push(L.marker(g.at,{icon:L.divIcon({className:'lm-num',html:'<span>'+esc(g.g)+'</span>',iconSize:[44,14],iconAnchor:[22,7]}),interactive:false,keyboard:false}));
  });
  var numLayer=L.layerGroup(nums);
  function labels(){var on=map.getZoom()>=16.75;if(on&&!map.hasLayer(numLayer))numLayer.addTo(map);else if(!on&&map.hasLayer(numLayer))map.removeLayer(numLayer);}
  map.on('zoomend',function(){labels();widths();shapes.forEach(function(s){s.setStyle({weight:w()});});});
  var Key=L.Control.extend({options:{position:'topright'},onAdd:function(){var d=L.DomUtil.create('div','lm-key');
    d.innerHTML='<b>Gates by airline</b>'+D.key.map(function(k){return '<div><i style="background:'+k[2]+(k[0]?'':';opacity:.6')+'"></i>'+esc(k[1])+' <span>'+k[3]+'</span></div>';}).join('');
    if(el.clientWidth<640)d.classList.add('shut');d.querySelector('b').onclick=function(){d.classList.toggle('shut');};
    L.DomEvent.disableClickPropagation(d);L.DomEvent.disableScrollPropagation(d);return d;}});
  new Key().addTo(map);
  map.fitBounds(bounds,{padding:[16,16]});map.setMinZoom(Math.max(1,map.getZoom()-2));
  map.setMaxBounds(bounds.pad(1.5));widths();labels();shapes.forEach(function(s){s.setStyle({weight:w()});});
  // planes parked at the gates, as at the airport's busiest moment of a recent day (airline and size only)
  (function(){if(!map.getPane('planes')){map.createPane('planes').style.zIndex=450;}var PR=L.canvas({padding:0.5,pane:'planes'});
  function shape(p,dx,dy){var lat=p[0],h=p[2]*Math.PI/180,S=p[3],Ln=p[4],k=Math.cos(lat*Math.PI/180),f=Math.max(3,S*0.105),ts=S*0.17;
    var half=[[0,.5],[.35*f/Ln,.47],[.5*f/Ln,.4],[.5*f/Ln,.06],[.5*S/Ln,-.11],[.5*S/Ln,-.18],[.5*f/Ln,-.09],[.5*f/Ln,-.36],[ts/Ln,-.45],[ts/Ln,-.5],[.15*f/Ln,-.47],[0,-.5]];
    return function(pts){return pts.map(function(q){var x=q[0]*Ln,y=q[1]*Ln,e=x*Math.cos(h)+y*Math.sin(h)+(dx||0),n=-x*Math.sin(h)+y*Math.cos(h)+(dy||0);
      return [lat+n/110540,p[1]+e/(111320*k)];});}(half.concat(half.slice(0,-1).reverse().map(function(q){return [-q[0],q[1]];})));}
  function tail(p){var lat=p[0],h=p[2]*Math.PI/180,S=p[3],Ln=p[4],k=Math.cos(lat*Math.PI/180),f=Math.max(3,S*0.105),ts=S*0.17;
    var half=[[0,-.3],[.5*f/Ln,-.34],[ts/Ln,-.45],[ts/Ln,-.5],[.15*f/Ln,-.47],[0,-.5]];
    return half.concat(half.slice(0,-1).reverse().map(function(q){return [-q[0],q[1]];})).map(function(q){var x=q[0]*Ln,y=q[1]*Ln;
      return [lat+(-x*Math.sin(h)+y*Math.cos(h))/110540,p[1]+(x*Math.cos(h)+y*Math.sin(h))/(111320*k)];});}
  (A.planes||[]).forEach(function(p){
    L.polygon(shape(p,2.5,-2.5),{renderer:PR,stroke:false,fillColor:'#1c2530',fillOpacity:0.22,interactive:false}).addTo(map);
    L.polygon(shape(p),{renderer:PR,color:'#6f7782',weight:0.8,fillColor:'#fbfbf8',fillOpacity:1,interactive:false}).addTo(map);
    L.polygon(tail(p),{renderer:PR,stroke:false,fillColor:p[5],fillOpacity:1,interactive:false}).addTo(map);});
  // jet bridges (ROOF_AIRPORTS): white, with a shadow, joints, a drive unit, the rotunda at the terminal and the cab
  (A.bridges||[]).forEach(function(b){
    // one tunnel from (la,lo) to (la2,lo2); `cab` = the end at the door, with its drive unit and cab
    function tunnel(la,lo,la2,lo2,cab){var k=Math.cos(la*Math.PI/180),e=(lo2-lo)*111320*k,n=(la2-la)*110540,
      l=Math.sqrt(e*e+n*n),h=Math.atan2(e,n)*180/Math.PI;
      function bx(a0,a1,c0,c1,c,o){return L.polygon(mbox(la,lo,h,a0,a1,c0,c1),Object.assign({renderer:PR,stroke:false,fillColor:c,fillOpacity:1,interactive:false},o||{})).addTo(map);}
      L.polygon(mbox(la-1.6/110540,lo+1.6/(111320*k),h,0,l,-1.7,1.7),{renderer:PR,stroke:false,fillColor:'#1c2530',fillOpacity:0.2,interactive:false}).addTo(map);
      if(cab)bx(l*0.68-0.9,l*0.68+0.9,-2.3,2.3,'#3b4048');
      var sd=function(a0,a1,c0,c1,c){var q=mbox(la-1.5/110540,lo,h,a0,a1,c0,c1);return L.polygon(q,{renderer:PR,stroke:true,color:c,weight:0.6,fillColor:c,fillOpacity:1,interactive:false}).addTo(map);};
      sd(0.8,l,-1.6,1.6,'#a7aeb7');if(cab)bx(l*0.68-0.25,l*0.68+0.25,-0.5,0.5,'#4a5059');   // the tunnel's side, its leg
      bx(0,l,-1.6,1.6,'#ffffff',{stroke:true,color:'#7b838e',weight:0.8});
      bx(1,l-(cab?3.5:1),-1.25,1.25,'#f1f3f5');
      bx(1.5,l-(cab?3:1.5),-0.25,0.25,'#d3d8dd');
      [l/3,2*l/3].forEach(function(t){bx(t-0.2,t+0.2,-1.6,1.6,'#a3aab2');});
      if(cab){sd(l-(b[4]?3.4:2.8),l+(b[4]?0.4:0),-2.1,2.1,'#99a1ab');
        bx(l-(b[4]?3.4:2.8),l+(b[4]?0.4:0),-2.1,2.1,'#eef1f4',{stroke:true,color:'#6f7782',weight:0.8});
        bx(l-(b[4]?1.2:0.8),l+(b[4]?0.2:-0.2),-1.8,1.8,'#3d5a78');}}   // the cab's windows
    function rotunda(la,lo){
      L.circle([la,lo],{renderer:PR,radius:2.6,color:'#7b838e',weight:0.8,fillColor:'#ffffff',fillOpacity:1,interactive:false}).addTo(map);
      L.circle([la,lo],{renderer:PR,radius:1.1,stroke:false,fillColor:'#d3d8dd',fillOpacity:1,interactive:false}).addTo(map);}
    if(b.length>6){tunnel(b[0],b[1],b[5],b[6],false);tunnel(b[5],b[6],b[2],b[3],true);rotunda(b[5],b[6]);}   // turns at a hinge
    else tunnel(b[0],b[1],b[2],b[3],true);
    rotunda(b[0],b[1]);});})();
  var img=box.querySelector('img.shot');if(img)img.style.visibility='hidden';
  f.classList.add('live');
  // mice: the wheel zooms once the map is clicked, so the page still scrolls past it; touch: one finger scrolls the
  // page until 'Explore the map' is tapped, then it drags the map until 'Done'
  if(!touch){map.on('click',function(){map.scrollWheelZoom.enable();});
    map.on('mouseout',function(){map.scrollWheelZoom.disable();});}
  else{var b=document.createElement('button');b.className='lm-tap';b.type='button';b.textContent='Tap to explore the map';
    var d=document.createElement('button');d.className='lm-done';d.type='button';d.textContent='Done';
    box.appendChild(b);box.appendChild(d);
    b.onclick=function(){f.classList.add('active');map.dragging.enable();};
    d.onclick=function(){f.classList.remove('active');map.dragging.disable();};}
}
})();
