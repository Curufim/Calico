// M25: use ctx start/end points (battle target) when provided; map
// fallback guards every dereference instead of hardcoding event 2.
var _bulletStart = (typeof startPt !== 'undefined' && startPt) ? startPt : null;
var _bulletEnd = (typeof endPt !== 'undefined' && endPt) ? endPt : null;
if ((!_bulletStart || !_bulletEnd) &&
    typeof $gameMap !== 'undefined' && $gameMap &&
    typeof $gamePlayer !== 'undefined' && $gamePlayer) {
    var _tw = $gameMap.tileWidth(), _th = $gameMap.tileHeight();
    if (!_bulletStart) {
        _bulletStart = {
            x: $gamePlayer._realX * _tw + _tw / 2,
            y: $gamePlayer._realY * _th + _th / 2
        };
    }
    if (!_bulletEnd) {
        var _ev = (typeof $gameMap.event === 'function') ? $gameMap.event(2) : null;
        if (_ev) {
            _bulletEnd = { x: _ev._realX * _tw + _tw / 2, y: _ev._realY * _th + _th / 2 };
        }
    }
}
if (_bulletStart && _bulletEnd && window.ParticleCore) {
    var x1 = _bulletStart.x, y1 = _bulletStart.y;
    var x2 = _bulletEnd.x, y2 = _bulletEnd.y;
    var dx = x2 - x1, dy = y2 - y1;
    var dist = Math.sqrt(dx * dx + dy * dy) || 1, spd = 5;
    var life = Math.max(1, Math.ceil(dist / spd)), hit = false;
    ParticleCore.spawn({ tag: 'beam', image: 'beam', layer: 'world', space: 'world', blend: 'add', x: x1, y: y1, vx: (dx / dist) * spd, vy: (dy / dist) * spd, life: life, faceVelocity: true, scaleXStart: 0.7, scaleXEnd: 0.7, scaleYStart: 0.65, scaleYEnd: 0.5, opacityStart: 255, opacityEnd: 220, onUpdate: function(p) {
        if (!hit && (p.age >= life - 1 || Math.sqrt((p.x - x1) * (p.x - x1) + (p.y - y1) * (p.y - y1)) >= dist)) {
            hit = true;
            ParticleCore.createEmitter({ tag: 'beam', image: 'spark', layer: 'world', space: 'world', blend: 'add', angleMin: 0, angleMax: 360, speedMin: 1.5, speedMax: 4.5, scaleStart: 1.1, scaleEnd: 0.1, life: 16 }, { x: x2, y: y2, interval: 1, burstCount: 6, duration: 8 });
        }
    }});
}
