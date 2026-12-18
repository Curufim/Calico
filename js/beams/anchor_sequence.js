var sc = scene || SceneManager._scene;
var atk = attacker;
var tgt = target;

function scheduleAnchorShot(delayFrames, fromName, toName) {
    var fireShot = function() {
        if (!window.ParticleBeams || typeof window.ParticleBeams.fireBeam !== 'function') return;
        var originPt = window.ParticleBeams.getBattlerAnchor(atk, sc, fromName, true);
        var destPt = window.ParticleBeams.getBattlerAnchor(tgt, sc, toName, false);
        window.ParticleBeams.fireBeam(originPt, destPt, {
            image: spec.image || 'spark',
            blend: spec.blend || 'add',
            layer: spec.layer || 'world',
            space: spec.space || 'world',
            count: spec.count || 20,
            life: spec.life || 18,
            waveAmp: spec.waveAmp != null ? spec.waveAmp : 0,
            waveFreq: spec.waveFreq != null ? spec.waveFreq : 0.3,
            ribbon: !!spec.ribbon,
            taper: spec.taper !== false,
            scaleStart: spec.scaleStart != null ? spec.scaleStart : 1.0,
            scaleEnd: spec.scaleEnd != null ? spec.scaleEnd : 0.2,
            opacityStart: spec.opacityStart != null ? spec.opacityStart : 255,
            opacityEnd: spec.opacityEnd != null ? spec.opacityEnd : 0
        }, delayFrames);
    };

    if (delayFrames <= 0) {
        fireShot();
        return;
    }

    if (window.ParticleCore && typeof window.ParticleCore.spawn === 'function') {
        window.ParticleCore.spawn({
            tag: 'conductor',
            protected: true,
            image: 'glow',
            layer: 'world',
            space: 'world',
            blend: 'add',
            x: -9999,
            y: -9999,
            speed: 0,
            life: delayFrames,
            opacityStart: 0,
            opacityEnd: 0,
            onUpdate: function(p) {
                if (p.age >= delayFrames - 1) {
                    fireShot();
                }
            }
        });
    } else {
        setTimeout(fireShot, Math.round((delayFrames / 60) * 1000));
    }
}

// 1st shot (0s): 'hand' -> 'head'
scheduleAnchorShot(0, 'hand', 'head');

// 2nd shot (+2s / 120 frames): 'hand' -> 'chest'
scheduleAnchorShot(120, 'hand', 'chest');

// 3rd shot (+4s / 240 frames): 'hand' -> 'feet'
scheduleAnchorShot(240, 'hand', 'feet');