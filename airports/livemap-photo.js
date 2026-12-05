(function(){
var f=document.querySelector('figure.lm');if(!f||!window.L)return;
var box=f.querySelector('.lm-box');
Promise.all([f.dataset.map,f.dataset.photo].map(function(u){return fetch(u).then(function(r){if(!r.ok)throw r.status;return r.json();});})).then(function(a){a[0].photo=a[1];draw(a[0]);}).catch(function(){});
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
var DEMO='https://app.chockwise.com/demo';
function draw(D){
  var touch=window.matchMedia&&matchMedia('(pointer:coarse)').matches;
  var el=document.createElement('div');el.className='lm-map';box.appendChild(el);
  var map=L.map(el,{zoomSnap:0.25,zoomDelta:0.5,scrollWheelZoom:false,dragging:!touch,tap:false,attributionControl:true,
    zoomControl:true,preferCanvas:true,maxZoom:19});f._lm=map;
  map.attributionControl.setPrefix(false).addAttribution('Gates &copy; Chockwise · Flight data: FlightAware');
  var R=L.canvas({padding:0.5});
  var P=D.photo,layers={},cur=null;
  map.createPane('photo');map.getPane('photo').style.zIndex=150;
  // USGS: the overview always, the sharp squares from zoom 16 for the ones in view (each loads once it is wanted)
  (function(){var u=P.usgs,g=L.layerGroup(),over=L.imageOverlay(u.overview[0],[u.overview[1],u.overview[2]],{pane:'photo',className:'lm-ph'});
    var parts=u.tiles.map(function(t){return {b:L.latLngBounds(t[1],t[2]),l:null,t:t};});
    over.addTo(g);
    function sharp(){if(!map.hasLayer(g))return;var z=map.getZoom()>=15.5,v=map.getBounds().pad(0.3);
      parts.forEach(function(p){var want=z&&v.intersects(p.b);
        if(want&&!p.l){p.l=L.imageOverlay(p.t[0],[p.t[1],p.t[2]],{pane:'photo',className:'lm-ph'});}
        if(p.l){if(want&&!g.hasLayer(p.l))g.addLayer(p.l);}});}
    map.on('moveend zoomend',sharp);g.on('add',function(){setTimeout(sharp,0);});
    layers.usgs={layer:g,credit:u.credit,name:'USGS (free)'};})();
  if(P.esri)layers.esri={layer:L.tileLayer(P.esri.url,{pane:'photo',maxZoom:20,maxNativeZoom:19,className:'lm-ph'}),credit:P.esri.credit,name:'Esri'};
  function use(k){if(cur){map.removeLayer(layers[cur].layer);map.attributionControl.removeAttribution(layers[cur].credit);}
    cur=k;layers[k].layer.addTo(map);map.attributionControl.addAttribution(layers[k].credit);
    sw&&Array.prototype.forEach.call(sw.querySelectorAll('button'),function(b){b.classList.toggle('on',b.dataset.k===k);});}
  var sw=null,keys=Object.keys(layers);
  if(keys.length>1){var Sw=L.Control.extend({options:{position:'topleft'},onAdd:function(){var d=L.DomUtil.create('div','lm-sw');
    d.innerHTML='<b>Photo</b>'+keys.map(function(k){return '<button type="button" data-k="'+k+'">'+layers[k].name+'</button>';}).join('');
    d.addEventListener('click',function(e){var k=e.target.dataset&&e.target.dataset.k;if(k)use(k);});
    L.DomEvent.disableClickPropagation(d);sw=d;return d;}});new Sw().addTo(map);}
  use(location.hash==='#esri'&&layers.esri?'esri':'usgs');
  function widths(){}

  var names={};D.key.forEach(function(k){if(k[0])names[k[0]]=k[1];});
  var bounds=L.latLngBounds([]),nums=[],shapes=[];
  var narrow=el.clientWidth<640,under=document.createElement('div');under.className='lm-under';under.hidden=true;
  box.parentNode.insertBefore(under,box.nextSibling);
  function w(){return map.getZoom()>=16?1.5:0.6;}
  D.gates.forEach(function(g){g.o=g.o*0.35;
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
