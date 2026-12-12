var ev = $gameMap.event(2), tw = $gameMap.tileWidth(), th = $gameMap.tileHeight();
var x1 = $gamePlayer._realX * tw + tw / 2, y1 = $gamePlayer._realY * th + th / 2;
var x2 = ev._realX * tw + tw / 2, y2 = ev._realY * th + th / 2, dx = x2 - x1, dy = y2 - y1;
var dist = Math.hypot(dx, dy) || 1, spd = 5, life = Math.max(1, Math.ceil(dist / spd)), hit = false;
ParticleCore.spawn({ image: 'beam', layer: 'world', space: 'world', blend: 'add', x: x1, y: y1, vx: (dx / dist) * spd, vy: (dy / dist) * spd, life: life, faceVelocity: true, scaleXStart: 0.7, scaleXEnd: 0.7, scaleYStart: 0.65, scaleYEnd: 0.5, opacityStart: 255, opacityEnd: 220, onUpdate: function(p) {
  if (!hit && (p.age >= life - 1 || Math.hypot(p.x - x1, p.y - y1) >= dist)) { hit = true; ParticleCore.createEmitter({ image: 'spark', layer: 'world', space: 'world', blend: 'add', angleMin: 0, angleMax: 360, speedMin: 1.5, speedMax: 4.5, scaleStart: 1.1, scaleEnd: 0.1, life: 16 }, { x: x2, y: y2, interval: 1, burstCount: 6, duration: 8 }); }
}});