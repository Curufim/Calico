/*:
 * @plugindesc [legacy] Unified dynamic lighting, character shadows, and DDA/ramp region occlusion ($sun, $night, $dark, $light). Disabled; params inert (PLUGIN_NAME mismatch, MAJOR-05).
 * @author AI Collaborator
 *
 * @param SunFlicker
 * @type boolean
 * @text Sun Subtle Flicker
 * @desc Enable subtle flicker on sun lighting (off by default).
 * @default false
 *
 * @param DefaultFlicker
 * @type boolean
 * @text Default Light Flicker
 * @desc Enable mild flicker by default on $light events and player light when flicker flag is omitted.
 * @default true
 *
 * @param PlayerLightDefaultIntensity
 * @type number
 * @min 0
 * @max 4
 * @text Player Light Default Intensity (0-4)
 * @desc Default falloff/strength intensity (0-4) used on $night and $dark maps.
 * @default 3
 *
 * @param PlayerLightDefaultRadius
 * @type number
 * @min 0
 * @max 4
 * @text Player Light Default Radius (0-4)
 * @desc Default radius tier (0-4) used on $night and $dark maps.
 * @default 3
 *
 * @param PlayerLightActiveByDefault
 * @type boolean
 * @text Player Light Active on Night/Dark
 * @desc Automatically enable player light on $night and $dark maps unless toggled off by plugin command.
 * @default true
 *
 * @param NightDarknessAlpha
 * @type number
 * @decimals 2
 * @min 0.00
 * @max 1.00
 * @text Night Darkness Opacity
 * @desc Ambient darkness overlay opacity on $night maps (0.00 - 1.00).
 * @default 0.55
 *
 * @param DarkShroudAlpha
 * @type number
 * @decimals 2
 * @min 0.00
 * @max 1.00
 * @text Dark Map Shroud Opacity
 * @desc Darkness opacity in unlit areas on $dark maps (1.00 = completely dark).
 * @default 1.00
 *
 * @param PrimaryShadowOpacity
 * @type number
 * @min 0
 * @max 255
 * @text Primary Sun Shadow Opacity
 * @desc Opacity of the main directional sun shadow (0 - 255).
 * @default 110
 *
 * @param SecondaryShadowOpacity
 * @type number
 * @min 0
 * @max 255
 * @text Secondary Light Shadow Opacity
 * @desc Opacity of cast shadows from nearby $light sources (0 - 255).
 * @default 65
 *
 * @param ShadowSkew
 * @type number
 * @decimals 2
 * @min 0.00
 * @max 1.50
 * @text Shadow Lean Amount
 * @desc Horizontal shear amount for cast shadows.
 * @default 0.45
 *
 * @param ShadowHeightScale
 * @type number
 * @decimals 2
 * @min 0.10
 * @max 1.00
 * @text Shadow Vertical Scale
 * @desc Vertical squash ratio for cast shadows.
 * @default 0.45
 *
 * @param EnableRegionRaycast
 * @type boolean
 * @text Enable Region Light Blocking
 * @desc Cast DDA rays from light sources and soften/block light using painted Region IDs (R tab).
 * @default true
 *
 * @param RegionOcclusionOpacity
 * @type number
 * @decimals 2
 * @min 0.00
 * @max 1.00
 * @text Region Occlusion Cutout Strength
 * @desc Light cutout multiplier at full block/ramp end (0.00 = full shadow, 1.00 = no blocking).
 * @default 0.25
 *
 * @param RayCount
 * @type number
 * @min 36
 * @max 360
 * @text Raycast Ray Count
 * @desc Number of 360-degree DDA rays per light source (128-180 recommended for smooth corners).
 * @default 144
 *
 * @param SoftBlockAttenuation
 * @type number
 * @decimals 2
 * @min 0.05
 * @max 0.95
 * @text Soft Block Pass Ratio (Region 10)
 * @desc Portion of light reach retained when passing through soft-block region (default 0.45).
 * @default 0.45
 *
 * @param RegionFullBlock
 * @type number
 * @min 0
 * @max 255
 * @text [Region ID] Full Block (All Sides)
 * @desc Region ID that occludes light coming from any direction.
 * @default 1
 *
 * @param RegionBlockSouth
 * @type number
 * @min 0
 * @max 255
 * @text [Region ID] Block From South
 * @desc Region ID that occludes light coming from the south (ray moving north).
 * @default 2
 *
 * @param RegionBlockNorth
 * @type number
 * @min 0
 * @max 255
 * @text [Region ID] Block From North
 * @desc Region ID that occludes light coming from the north (ray moving south).
 * @default 3
 *
 * @param RegionBlockWest
 * @type number
 * @min 0
 * @max 255
 * @text [Region ID] Block From West
 * @desc Region ID that occludes light coming from the west (ray moving east).
 * @default 4
 *
 * @param RegionBlockEast
 * @type number
 * @min 0
 * @max 255
 * @text [Region ID] Block From East
 * @desc Region ID that occludes light coming from the east (ray moving west).
 * @default 5
 *
 * @param RegionBlockSouthWest
 * @type number
 * @min 0
 * @max 255
 * @text [Region ID] Block From South & West
 * @desc Region ID that occludes light coming from south or west.
 * @default 6
 *
 * @param RegionBlockSouthEast
 * @type number
 * @min 0
 * @max 255
 * @text [Region ID] Block From South & East
 * @desc Region ID that occludes light coming from south or east.
 * @default 7
 *
 * @param RegionBlockNorthWest
 * @type number
 * @min 0
 * @max 255
 * @text [Region ID] Block From North & West
 * @desc Region ID that occludes light coming from north or west.
 * @default 8
 *
 * @param RegionBlockNorthEast
 * @type number
 * @min 0
 * @max 255
 * @text [Region ID] Block From North & East
 * @desc Region ID that occludes light coming from north or east.
 * @default 9
 *
 * @param RegionSoftBlock
 * @type number
 * @min 0
 * @max 255
 * @text [Region ID] Soft / Partial Block
 * @desc Region ID that partially dims/shortens light rather than hard-blocking.
 * @default 10
 *
 * @param RegionCenterHorizontal
 * @type number
 * @min 0
 * @max 255
 * @text [Region ID] Center Horizontal Cut (---)
 * @desc Occludes rays crossing the horizontal midline through the tile center.
 * @default 11
 *
 * @param RegionCenterVertical
 * @type number
 * @min 0
 * @max 255
 * @text [Region ID] Center Vertical Cut (|)
 * @desc Occludes rays crossing the vertical midline through the tile center.
 * @default 12
 *
 * @param RegionCenterDiagSlash
 * @type number
 * @min 0
 * @max 255
 * @text [Region ID] Center Diagonal Cut (/)
 * @desc Occludes rays crossing the / diagonal through the tile center.
 * @default 13
 *
 * @param RegionCenterDiagBackslash
 * @type number
 * @min 0
 * @max 255
 * @text [Region ID] Center Diagonal Cut (\)
 * @desc Occludes rays crossing the \ diagonal through the tile center.
 * @default 14
 *
 * @param RegionRampHorizToNorth
 * @type number
 * @min 0
 * @max 255
 * @text [Region ID] Ramp Mid-Horiz -> North (15)
 * @desc Unblocked at horizontal center (y=cy), increasing block up to North edge (y=mapY).
 * @default 15
 *
 * @param RegionRampHorizToSouth
 * @type number
 * @min 0
 * @max 255
 * @text [Region ID] Ramp Mid-Horiz -> South (16)
 * @desc Unblocked at horizontal center (y=cy), increasing block down to South edge (y=mapY+1).
 * @default 16
 *
 * @param RegionRampVertToWest
 * @type number
 * @min 0
 * @max 255
 * @text [Region ID] Ramp Mid-Vert -> West (17)
 * @desc Unblocked at vertical center (x=cx), increasing block left to West edge (x=mapX).
 * @default 17
 *
 * @param RegionRampVertToEast
 * @type number
 * @min 0
 * @max 255
 * @text [Region ID] Ramp Mid-Vert -> East (18)
 * @desc Unblocked at vertical center (x=cx), increasing block right to East edge (x=mapX+1).
 * @default 18
 *
 * @param RegionRampSlashToNW
 * @type number
 * @min 0
 * @max 255
 * @text [Region ID] Ramp Slash (/) -> NW (19)
 * @desc Unblocked on / diagonal, increasing block toward North-West corner.
 * @default 19
 *
 * @param RegionRampSlashToSE
 * @type number
 * @min 0
 * @max 255
 * @text [Region ID] Ramp Slash (/) -> SE (20)
 * @desc Unblocked on / diagonal, increasing block toward South-East corner.
 * @default 20
 *
 * @param RegionRampBackslashToNE
 * @type number
 * @min 0
 * @max 255
 * @text [Region ID] Ramp Backslash (\) -> NE (21)
 * @desc Unblocked on \ diagonal, increasing block toward North-East corner.
 * @default 21
 *
 * @param RegionRampBackslashToSW
 * @type number
 * @min 0
 * @max 255
 * @text [Region ID] Ramp Backslash (\) -> SW (22)
 * @desc Unblocked on \ diagonal, increasing block toward South-West corner.
 * @default 22
 *
 * @help
 * ============================================================================
 * DynamicLighting.js — Unified Lighting, Shadows & Ramp/Edge Occlusion
 * ============================================================================
 * Individual Region Annotations (Paint on Tileset R Tab):
 *   Region 1  : Blocks light arriving from any side of the tile.
 *   Region 2  : Blocks light arriving from the south (ray moving north).
 *   Region 3  : Blocks light arriving from the north (ray moving south).
 *   Region 4  : Blocks light arriving from the west (ray moving east).
 *   Region 5  : Blocks light arriving from the east (ray moving west).
 *   Region 6  : Blocks light arriving from the south or west side.
 *   Region 7  : Blocks light arriving from the south or east side.
 *   Region 8  : Blocks light arriving from the north or west side.
 *   Region 9  : Blocks light arriving from the north or east side.
 *   Region 10 : Soft block; shortens and attenuates light passing through.
 *   Region 11 : Hard center cut along horizontal midline (y = cy).
 *   Region 12 : Hard center cut along vertical midline (x = cx).
 *   Region 13 : Hard center cut along '/' diagonal through tile center.
 *   Region 14 : Hard center cut along '\' diagonal through tile center.
 *   Region 15 : Ramp from horizontal midline (0 block) to north edge (full).
 *   Region 16 : Ramp from horizontal midline (0 block) to south edge (full).
 *   Region 17 : Ramp from vertical midline (0 block) to west edge (full).
 *   Region 18 : Ramp from vertical midline (0 block) to east edge (full).
 *   Region 19 : Ramp from '/' diagonal (0 block) to north-west corner (full).
 *   Region 20 : Ramp from '/' diagonal (0 block) to south-east corner (full).
 *   Region 21 : Ramp from '\' diagonal (0 block) to north-east corner (full).
 *   Region 22 : Ramp from '\' diagonal (0 block) to south-west corner (full).
 * ============================================================================
 */

(function() {
    'use strict';

    var PLUGIN_NAME = 'DynamicLighting';
    var params = PluginManager.parameters(PLUGIN_NAME);

    function parseBool(val, def) {
        if (val === undefined || val === null) return def;
        return String(val).toLowerCase() === 'true';
    }

    function parseDecimal(val, def) {
        if (val === undefined || val === null || String(val).trim() === '') return def;
        var n = Number(String(val).trim().replace(',', '.'));
        return isNaN(n) ? def : n;
    }

    function clamp(val, min, max) {
        if (isNaN(val)) return min;
        return Math.max(min, Math.min(max, val));
    }

    var SUN_FLICKER               = parseBool(params['SunFlicker'], false);
    var DEFAULT_FLICKER           = parseBool(params['DefaultFlicker'], true);
    var PLAYER_LIGHT_DEF_INTENSITY= Math.floor(clamp(parseDecimal(params['PlayerLightDefaultIntensity'], 1), 0, 4));
    var PLAYER_LIGHT_DEF_RADIUS   = Math.floor(clamp(parseDecimal(params['PlayerLightDefaultRadius'], 2), 0, 4));
    var PLAYER_LIGHT_AUTO_NIGHT   = parseBool(params['PlayerLightActiveByDefault'], true);
    var NIGHT_DARKNESS_ALPHA      = clamp(parseDecimal(params['NightDarknessAlpha'], 0.55), 0, 1);
    var DARK_SHROUD_ALPHA         = clamp(parseDecimal(params['DarkShroudAlpha'], 1.00), 0, 1);
    var PRIMARY_SHADOW_OPACITY    = Math.floor(clamp(parseDecimal(params['PrimaryShadowOpacity'], 110), 0, 255));
    var SECONDARY_SHADOW_OPACITY  = Math.floor(clamp(parseDecimal(params['SecondaryShadowOpacity'], 65), 0, 255));
    var SHADOW_SKEW               = clamp(parseDecimal(params['ShadowSkew'], 0.45), 0, 1.5);
    var SHADOW_SCALE_Y            = clamp(parseDecimal(params['ShadowHeightScale'], 0.45), 0.1, 1.0);

    var ENABLE_REGION_RAYCAST     = parseBool(params['EnableRegionRaycast'], true);
    var REGION_OCCLUSION_OPACITY  = clamp(parseDecimal(params['RegionOcclusionOpacity'], 0.25), 0.00, 1.00);
    var RAY_COUNT                 = Math.floor(clamp(parseDecimal(params['RayCount'], 144), 36, 360));
    var SOFT_BLOCK_ATTENUATION    = clamp(parseDecimal(params['SoftBlockAttenuation'], 0.45), 0.05, 0.95);

    var REGION_IDS = {
        FULL_BLOCK:       Math.floor(clamp(parseDecimal(params['RegionFullBlock'], 1), 0, 255)),
        BLOCK_FROM_SOUTH: Math.floor(clamp(parseDecimal(params['RegionBlockSouth'], 2), 0, 255)),
        BLOCK_FROM_NORTH: Math.floor(clamp(parseDecimal(params['RegionBlockNorth'], 3), 0, 255)),
        BLOCK_FROM_WEST:  Math.floor(clamp(parseDecimal(params['RegionBlockWest'], 4), 0, 255)),
        BLOCK_FROM_EAST:  Math.floor(clamp(parseDecimal(params['RegionBlockEast'], 5), 0, 255)),
        BLOCK_SW:         Math.floor(clamp(parseDecimal(params['RegionBlockSouthWest'], 6), 0, 255)),
        BLOCK_SE:         Math.floor(clamp(parseDecimal(params['RegionBlockSouthEast'], 7), 0, 255)),
        BLOCK_NW:         Math.floor(clamp(parseDecimal(params['RegionBlockNorthWest'], 8), 0, 255)),
        BLOCK_NE:         Math.floor(clamp(parseDecimal(params['RegionBlockNorthEast'], 9), 0, 255)),
        SOFT_BLOCK:       Math.floor(clamp(parseDecimal(params['RegionSoftBlock'], 10), 0, 255)),
        CENTER_HORIZ:     Math.floor(clamp(parseDecimal(params['RegionCenterHorizontal'], 11), 0, 255)),
        CENTER_VERT:      Math.floor(clamp(parseDecimal(params['RegionCenterVertical'], 12), 0, 255)),
        CENTER_SLASH:     Math.floor(clamp(parseDecimal(params['RegionCenterDiagSlash'], 13), 0, 255)),
        CENTER_BACKSLASH: Math.floor(clamp(parseDecimal(params['RegionCenterDiagBackslash'], 14), 0, 255)),
        RAMP_HORIZ_NORTH: Math.floor(clamp(parseDecimal(params['RegionRampHorizToNorth'], 15), 0, 255)),
        RAMP_HORIZ_SOUTH: Math.floor(clamp(parseDecimal(params['RegionRampHorizToSouth'], 16), 0, 255)),
        RAMP_VERT_WEST:   Math.floor(clamp(parseDecimal(params['RegionRampVertToWest'], 17), 0, 255)),
        RAMP_VERT_EAST:   Math.floor(clamp(parseDecimal(params['RegionRampVertToEast'], 18), 0, 255)),
        RAMP_SLASH_NW:    Math.floor(clamp(parseDecimal(params['RegionRampSlashToNW'], 19), 0, 255)),
        RAMP_SLASH_SE:    Math.floor(clamp(parseDecimal(params['RegionRampSlashToSE'], 20), 0, 255)),
        RAMP_BACKSLASH_NE:Math.floor(clamp(parseDecimal(params['RegionRampBackslashToNE'], 21), 0, 255)),
        RAMP_BACKSLASH_SW:Math.floor(clamp(parseDecimal(params['RegionRampBackslashToSW'], 22), 0, 255))
    };

    var LIGHT_RADIUS_TILES = {
        0: 0.0,
        1: 2.0,
        2: 3.5,
        3: 5.5,
        4: 7.5
    };

    var LIGHT_INTENSITY_CURVE = {
        1: { exponent: 2.6, peakCut: 0.85, midStop: 0.45, midAlpha: 0.24, outerStop: 0.72, outerAlpha: 0.05 },
        2: { exponent: 1.9, peakCut: 0.92, midStop: 0.55, midAlpha: 0.42, outerStop: 0.80, outerAlpha: 0.11 },
        3: { exponent: 1.4, peakCut: 0.97, midStop: 0.65, midAlpha: 0.62, outerStop: 0.86, outerAlpha: 0.20 },
        4: { exponent: 1.0, peakCut: 1.00, midStop: 0.75, midAlpha: 0.80, outerStop: 0.92, outerAlpha: 0.34 }
    };

    var DIR_VECTORS = {
        'south':      { x:  0, y:  1 },
        'north':      { x:  0, y: -1 },
        'east':       { x:  1, y:  0 },
        'west':       { x: -1, y:  0 },
        'south-east': { x:  1, y:  1 },
        'south-west': { x: -1, y:  1 },
        'north-east': { x:  1, y: -1 },
        'north-west': { x: -1, y: -1 }
    };

    function normalizeDirName(name) {
        if (!name) return null;
        var clean = String(name).trim().toLowerCase().replace(/[_\s]+/g, '-');
        if (clean === 'sw') clean = 'south-west';
        if (clean === 'se') clean = 'south-east';
        if (clean === 'nw') clean = 'north-west';
        if (clean === 'ne') clean = 'north-east';
        return DIR_VECTORS[clean] ? clean : null;
    }

    function oppositeDirName(dirName) {
        var v = DIR_VECTORS[dirName];
        if (!v) return 'south-west';
        var ox = -v.x;
        var oy = -v.y;
        var keys = Object.keys(DIR_VECTORS);
        for (var i = 0; i < keys.length; i++) {
            var k = keys[i];
            if (DIR_VECTORS[k].x === ox && DIR_VECTORS[k].y === oy) {
                return k;
            }
        }
        return 'south-west';
    }

    function parseFlickerFlag(rawVal, fallback) {
        if (rawVal === undefined || rawVal === null || String(rawVal).trim() === '') {
            return fallback;
        }
        var clean = String(rawVal).trim().toLowerCase();
        return (clean === '1' || clean === 'true');
    }

    function parseEventLightTag(note) {
        if (!note) return null;
        var match = note.match(/\$light\s*:?\s*\[\s*([0-4])\s*,\s*([0-4])\s*(?:,\s*([01]|true|false))?\s*\]/i);
        if (match) {
            return {
                intensity: Math.floor(clamp(Number(match[1]), 0, 4)),
                radius: Math.floor(clamp(Number(match[2]), 0, 4)),
                flicker: parseFlickerFlag(match[3], DEFAULT_FLICKER)
            };
        }
        var twoArg = note.match(/\$light\s*:?\s*\[\s*([0-4])\s*,\s*([0-4])\s*\]/i);
        if (twoArg) {
            return {
                intensity: Math.floor(clamp(Number(twoArg[1]), 0, 4)),
                radius: Math.floor(clamp(Number(twoArg[2]), 0, 4)),
                flicker: DEFAULT_FLICKER
            };
        }
        return null;
    }

    function getEventIdSafe(event) {
        if (!event) return 0;
        if (typeof event.eventId === 'function') return Number(event.eventId()) || 0;
        return Number(event._eventId) || 0;
    }

    //-------------------------------------------------------------------------
    // Segment Intersection & Progressive Ramp Block Evaluator (15..22)
    //-------------------------------------------------------------------------
    function segmentIntersectT(ax, ay, bx, by, cx, cy, dx, dy) {
        var rx = bx - ax;
        var ry = by - ay;
        var sx = dx - cx;
        var sy = dy - cy;
        var denom = rx * sy - ry * sx;
        if (Math.abs(denom) < 1e-9) return null;

        var qpx = cx - ax;
        var qpy = cy - ay;
        var t = (qpx * sy - qpy * sx) / denom;
        var u = (qpx * ry - qpy * rx) / denom;

        if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
            return t;
        }
        return null;
    }

    // Returns ramp block factor [0..1] at tile-space point (tx, ty) inside tile (mapX, mapY).
    // 0.0 on the starting midline (unblocked), increasing to 1.0 at the target edge/corner.
    function computeRampBlockFactor(regionId, tx, ty, mapX, mapY) {
        var cx = mapX + 0.5;
        var cy = mapY + 0.5;
        var dx = tx - cx; // -0.5 (west edge) .. +0.5 (east edge)
        var dy = ty - cy; // -0.5 (north edge) .. +0.5 (south edge)

        // 15: Horizontal midline (dy=0, 0 block) -> North edge (dy=-0.5, 1.0 block)
        if (REGION_IDS.RAMP_HORIZ_NORTH > 0 && regionId === REGION_IDS.RAMP_HORIZ_NORTH) {
            return clamp((-dy) / 0.5, 0, 1);
        }
        // 16: Horizontal midline (dy=0, 0 block) -> South edge (dy=+0.5, 1.0 block)
        if (REGION_IDS.RAMP_HORIZ_SOUTH > 0 && regionId === REGION_IDS.RAMP_HORIZ_SOUTH) {
            return clamp(dy / 0.5, 0, 1);
        }
        // 17: Vertical midline (dx=0, 0 block) -> West edge (dx=-0.5, 1.0 block)
        if (REGION_IDS.RAMP_VERT_WEST > 0 && regionId === REGION_IDS.RAMP_VERT_WEST) {
            return clamp((-dx) / 0.5, 0, 1);
        }
        // 18: Vertical midline (dx=0, 0 block) -> East edge (dx=+0.5, 1.0 block)
        if (REGION_IDS.RAMP_VERT_EAST > 0 && regionId === REGION_IDS.RAMP_VERT_EAST) {
            return clamp(dx / 0.5, 0, 1);
        }

        // Diagonal '/' runs from (mapX, mapY+1) to (mapX+1, mapY), so dx + dy = 0 on the '/' midline.
        // 19: Slash '/' -> North-West corner (dx=-0.5, dy=-0.5 => -(dx+dy)=1.0)
        if (REGION_IDS.RAMP_SLASH_NW > 0 && regionId === REGION_IDS.RAMP_SLASH_NW) {
            return clamp((-(dx + dy)) / 1.0, 0, 1);
        }
        // 20: Slash '/' -> South-East corner (dx=+0.5, dy=+0.5 => (dx+dy)=1.0)
        if (REGION_IDS.RAMP_SLASH_SE > 0 && regionId === REGION_IDS.RAMP_SLASH_SE) {
            return clamp((dx + dy) / 1.0, 0, 1);
        }

        // Diagonal '\' runs from (mapX, mapY) to (mapX+1, mapY+1), so dx - dy = 0 on the '\' midline.
        // 21: Backslash '\' -> North-East corner (dx=+0.5, dy=-0.5 => (dx-dy)=1.0)
        if (REGION_IDS.RAMP_BACKSLASH_NE > 0 && regionId === REGION_IDS.RAMP_BACKSLASH_NE) {
            return clamp((dx - dy) / 1.0, 0, 1);
        }
        // 22: Backslash '\' -> South-West corner (dx=-0.5, dy=+0.5 => -(dx-dy)=1.0)
        if (REGION_IDS.RAMP_BACKSLASH_SW > 0 && regionId === REGION_IDS.RAMP_BACKSLASH_SW) {
            return clamp((-(dx - dy)) / 1.0, 0, 1);
        }

        return 0;
    }

    function isRampRegion(regionId) {
        if (!regionId || regionId <= 0) return false;
        return (
            (REGION_IDS.RAMP_HORIZ_NORTH > 0  && regionId === REGION_IDS.RAMP_HORIZ_NORTH) ||
            (REGION_IDS.RAMP_HORIZ_SOUTH > 0  && regionId === REGION_IDS.RAMP_HORIZ_SOUTH) ||
            (REGION_IDS.RAMP_VERT_WEST > 0    && regionId === REGION_IDS.RAMP_VERT_WEST) ||
            (REGION_IDS.RAMP_VERT_EAST > 0    && regionId === REGION_IDS.RAMP_VERT_EAST) ||
            (REGION_IDS.RAMP_SLASH_NW > 0     && regionId === REGION_IDS.RAMP_SLASH_NW) ||
            (REGION_IDS.RAMP_SLASH_SE > 0     && regionId === REGION_IDS.RAMP_SLASH_SE) ||
            (REGION_IDS.RAMP_BACKSLASH_NE > 0 && regionId === REGION_IDS.RAMP_BACKSLASH_NE) ||
            (REGION_IDS.RAMP_BACKSLASH_SW > 0 && regionId === REGION_IDS.RAMP_BACKSLASH_SW)
        );
    }

    function checkCenterBlockerHit(regionId, startTileX, startTileY, rayDirX, rayDirY, t0Tiles, t1Tiles, mapX, mapY) {
        var cx = mapX + 0.5;
        var cy = mapY + 0.5;

        var ax = startTileX + rayDirX * t0Tiles;
        var ay = startTileY + rayDirY * t0Tiles;
        var bx = startTileX + rayDirX * t1Tiles;
        var by = startTileY + rayDirY * t1Tiles;

        var hitT = null;

        if (REGION_IDS.CENTER_HORIZ > 0 && regionId === REGION_IDS.CENTER_HORIZ) {
            hitT = segmentIntersectT(ax, ay, bx, by, mapX, cy, mapX + 1, cy);
        } else if (REGION_IDS.CENTER_VERT > 0 && regionId === REGION_IDS.CENTER_VERT) {
            hitT = segmentIntersectT(ax, ay, bx, by, cx, mapY, cx, mapY + 1);
        } else if (REGION_IDS.CENTER_SLASH > 0 && regionId === REGION_IDS.CENTER_SLASH) {
            hitT = segmentIntersectT(ax, ay, bx, by, mapX, mapY + 1, mapX + 1, mapY);
        } else if (REGION_IDS.CENTER_BACKSLASH > 0 && regionId === REGION_IDS.CENTER_BACKSLASH) {
            hitT = segmentIntersectT(ax, ay, bx, by, mapX, mapY, mapX + 1, mapY + 1);
        }

        if (hitT === null) return null;
        return t0Tiles + hitT * (t1Tiles - t0Tiles);
    }

    function isCenterBlockerRegion(regionId) {
        if (!regionId || regionId <= 0) return false;
        return (
            (REGION_IDS.CENTER_HORIZ > 0 && regionId === REGION_IDS.CENTER_HORIZ) ||
            (REGION_IDS.CENTER_VERT > 0 && regionId === REGION_IDS.CENTER_VERT) ||
            (REGION_IDS.CENTER_SLASH > 0 && regionId === REGION_IDS.CENTER_SLASH) ||
            (REGION_IDS.CENTER_BACKSLASH > 0 && regionId === REGION_IDS.CENTER_BACKSLASH)
        );
    }

    function evaluateRegionOcclusion(regionId, stepX, stepY) {
        if (!regionId || regionId <= 0) return 'none';

        if (REGION_IDS.FULL_BLOCK > 0 && regionId === REGION_IDS.FULL_BLOCK) {
            return 'hard';
        }
        if (REGION_IDS.SOFT_BLOCK > 0 && regionId === REGION_IDS.SOFT_BLOCK) {
            return 'soft';
        }

        var fromSouth = (stepY < 0);
        var fromNorth = (stepY > 0);
        var fromWest  = (stepX > 0);
        var fromEast  = (stepX < 0);

        if (REGION_IDS.BLOCK_FROM_SOUTH > 0 && regionId === REGION_IDS.BLOCK_FROM_SOUTH && fromSouth) return 'hard';
        if (REGION_IDS.BLOCK_FROM_NORTH > 0 && regionId === REGION_IDS.BLOCK_FROM_NORTH && fromNorth) return 'hard';
        if (REGION_IDS.BLOCK_FROM_WEST > 0  && regionId === REGION_IDS.BLOCK_FROM_WEST && fromWest)   return 'hard';
        if (REGION_IDS.BLOCK_FROM_EAST > 0  && regionId === REGION_IDS.BLOCK_FROM_EAST && fromEast)   return 'hard';
        if (REGION_IDS.BLOCK_SW > 0         && regionId === REGION_IDS.BLOCK_SW && (fromSouth || fromWest)) return 'hard';
        if (REGION_IDS.BLOCK_SE > 0         && regionId === REGION_IDS.BLOCK_SE && (fromSouth || fromEast)) return 'hard';
        if (REGION_IDS.BLOCK_NW > 0         && regionId === REGION_IDS.BLOCK_NW && (fromNorth || fromWest)) return 'hard';
        if (REGION_IDS.BLOCK_NE > 0         && regionId === REGION_IDS.BLOCK_NE && (fromNorth || fromEast)) return 'hard';

        return 'none';
    }

    // Evaluates progressive ramp blocking across segment [t0Tiles .. t1Tiles] inside (mapX, mapY).
    // Returns highest blockFactor [0..1] encountered along the segment.
    function sampleRampMaxBlock(regionId, startTileX, startTileY, rayDirX, rayDirY, t0Tiles, t1Tiles, mapX, mapY) {
        var maxBlock = 0;
        var samples = 6;
        for (var s = 0; s <= samples; s++) {
            var u = s / samples;
            var t = t0Tiles + u * (t1Tiles - t0Tiles);
            var px = startTileX + rayDirX * t;
            var py = startTileY + rayDirY * t;
            var b = computeRampBlockFactor(regionId, px, py, mapX, mapY);
            if (b > maxBlock) maxBlock = b;
        }
        return maxBlock;
    }

    function traceLightPolygonDDA(worldX, worldY, radiusPx) {
        var rays = [];
        if (!$gameMap || radiusPx <= 0) return rays;

        var tw = $gameMap.tileWidth();
        var th = $gameMap.tileHeight();
        var tileUnit = Math.max(1, Math.min(tw, th));
        var mapW = $gameMap.width();
        var mapH = $gameMap.height();

        var startTileX = worldX / tw;
        var startTileY = worldY / th;
        var maxDistTiles = radiusPx / tileUnit;

        for (var rIdx = 0; rIdx < RAY_COUNT; rIdx++) {
            var angle = (Math.PI * 2 * rIdx) / RAY_COUNT;
            var rayDirX = Math.cos(angle);
            var rayDirY = Math.sin(angle);

            var mapX = Math.floor(startTileX);
            var mapY = Math.floor(startTileY);

            var deltaDistX = (Math.abs(rayDirX) < 1e-8) ? 1e30 : Math.abs(1 / rayDirX);
            var deltaDistY = (Math.abs(rayDirY) < 1e-8) ? 1e30 : Math.abs(1 / rayDirY);

            var stepX = 0;
            var stepY = 0;
            var sideDistX = 0;
            var sideDistY = 0;

            if (rayDirX < 0) {
                stepX = -1;
                sideDistX = (startTileX - mapX) * deltaDistX;
            } else {
                stepX = 1;
                sideDistX = (mapX + 1.0 - startTileX) * deltaDistX;
            }

            if (rayDirY < 0) {
                stepY = -1;
                sideDistY = (startTileY - mapY) * deltaDistY;
            } else {
                stepY = 1;
                sideDistY = (mapY + 1.0 - startTileY) * deltaDistY;
            }

            var currentDistTiles = 0;
            var maxAllowedTiles = maxDistTiles;
            var clearDistTiles = maxDistTiles;
            var occluded = false;
            var rampBlock = 0;

            if (mapX >= 0 && mapY >= 0 && mapX < mapW && mapY < mapH) {
                var startReg = $gameMap.regionId(mapX, mapY);
                var nextBoundary0 = Math.min(sideDistX, sideDistY, maxAllowedTiles);

                if (isCenterBlockerRegion(startReg)) {
                    var centerHit = checkCenterBlockerHit(
                        startReg, startTileX, startTileY, rayDirX, rayDirY,
                        0, nextBoundary0, mapX, mapY
                    );
                    if (centerHit !== null) {
                        clearDistTiles = centerHit;
                        occluded = true;
                    }
                }

                if (isRampRegion(startReg)) {
                    var rBlock0 = sampleRampMaxBlock(
                        startReg, startTileX, startTileY, rayDirX, rayDirY,
                        0, nextBoundary0, mapX, mapY
                    );
                    if (rBlock0 > rampBlock) rampBlock = rBlock0;
                }
            }

            var safety = 0;
            while (safety++ < 256) {
                var nextStepX = 0;
                var nextStepY = 0;
                var hitDistTiles = 0;

                if (sideDistX < sideDistY) {
                    hitDistTiles = sideDistX;
                    sideDistX += deltaDistX;
                    mapX += stepX;
                    nextStepX = stepX;
                } else {
                    hitDistTiles = sideDistY;
                    sideDistY += deltaDistY;
                    mapY += stepY;
                    nextStepY = stepY;
                }

                if (hitDistTiles >= maxAllowedTiles) {
                    if (!occluded) clearDistTiles = maxAllowedTiles;
                    break;
                }

                currentDistTiles = hitDistTiles;

                if (mapX < 0 || mapY < 0 || mapX >= mapW || mapY >= mapH) {
                    if (!occluded) clearDistTiles = currentDistTiles;
                    break;
                }

                var regId = $gameMap.regionId(mapX, mapY);

                var occ = evaluateRegionOcclusion(regId, nextStepX, nextStepY);
                if (occ === 'hard') {
                    if (!occluded) {
                        clearDistTiles = currentDistTiles;
                        occluded = true;
                    }
                } else if (occ === 'soft') {
                    var remaining = Math.max(0, maxAllowedTiles - currentDistTiles);
                    maxAllowedTiles = currentDistTiles + remaining * SOFT_BLOCK_ATTENUATION;
                    if (!occluded) clearDistTiles = Math.min(clearDistTiles, maxAllowedTiles);
                }

                var exitDistTiles = Math.min(sideDistX, sideDistY, maxAllowedTiles);

                if (isCenterBlockerRegion(regId)) {
                    var cHit = checkCenterBlockerHit(
                        regId, startTileX, startTileY, rayDirX, rayDirY,
                        currentDistTiles, exitDistTiles, mapX, mapY
                    );
                    if (cHit !== null && !occluded) {
                        clearDistTiles = cHit;
                        occluded = true;
                    }
                }

                if (isRampRegion(regId)) {
                    var rBlock = sampleRampMaxBlock(
                        regId, startTileX, startTileY, rayDirX, rayDirY,
                        currentDistTiles, exitDistTiles, mapX, mapY
                    );
                    if (rBlock > rampBlock) rampBlock = rBlock;
                }
            }

            // Blend pass strength between 1.0 (unblocked) and REGION_OCCLUSION_OPACITY (blocked)
            var baseBlockedPass = REGION_OCCLUSION_OPACITY;
            var rampPass = 1.0 - rampBlock * (1.0 - baseBlockedPass);
            var effectivePass = occluded ? Math.min(baseBlockedPass, rampPass) : rampPass;

            var clearPx = Math.min(radiusPx, Math.max(0, clearDistTiles * tileUnit));
            var fullPx  = Math.min(radiusPx, Math.max(clearPx, maxAllowedTiles * tileUnit));

            rays.push({
                clearX: worldX + rayDirX * clearPx,
                clearY: worldY + rayDirY * clearPx,
                fullX:  worldX + rayDirX * fullPx,
                fullY:  worldY + rayDirY * fullPx,
                occluded: occluded,
                rampBlock: rampBlock,
                effectivePass: effectivePass
            });
        }

        return rays;
    }

    //-------------------------------------------------------------------------
    // Lighting Runtime State Manager
    //-------------------------------------------------------------------------
    var LightingManager = window.LightingManager = {
        _modeOverride: null,
        _sunDirOverride: null,
        _eventOverrides: {},
        _playerLightOverride: null,
        _tick: 0,
        _polygonCache: {},

        onMapSetup: function() {
            this._modeOverride = null;
            this._sunDirOverride = null;
            this._eventOverrides = {};
            this._playerLightOverride = null;
            this._polygonCache = {};
        },

        update: function() {
            this._tick++;
        },

        getCachedPolygon: function(key, worldX, worldY, radiusPx) {
            var qx = Math.round(worldX * 2) / 2;
            var qy = Math.round(worldY * 2) / 2;
            var qr = Math.round(radiusPx * 2) / 2;
            var cacheKey = key + '|' + qx + '|' + qy + '|' + qr + '|' + RAY_COUNT + '|' + REGION_OCCLUSION_OPACITY.toFixed(2);
            var cached = this._polygonCache[cacheKey];
            if (cached) return cached;

            var poly = traceLightPolygonDDA(qx, qy, qr);
            this._polygonCache[cacheKey] = poly;
            var keys = Object.keys(this._polygonCache);
            if (keys.length > 64) {
                delete this._polygonCache[keys[0]];
            }
            return poly;
        },

        getBaseMapConfig: function() {
            var note = ($dataMap && $dataMap.note) ? $dataMap.note : '';
            if (/\$dark\b/i.test(note)) {
                return { mode: 'dark', sunDir: null };
            }
            if (/\$night\b/i.test(note)) {
                return { mode: 'night', sunDir: null };
            }
            var sunMatch = note.match(/\$sun\s*:\s*([a-zA-Z\-_\s]+)/i);
            if (sunMatch) {
                var parsedDir = normalizeDirName(sunMatch[1]) || 'north-east';
                return { mode: 'sun', sunDir: parsedDir };
            }
            return { mode: 'sun', sunDir: 'east' };
        },

        getMode: function() {
            var base = this.getBaseMapConfig();
            return this._modeOverride || base.mode;
        },

        getSunDirection: function() {
            var base = this.getBaseMapConfig();
            return this._sunDirOverride || base.sunDir || 'north-east';
        },

        getShadowCastDirection: function() {
            return oppositeDirName(this.getSunDirection());
        },

        setMapLighting: function(modeName, sunDirArg) {
            var m = String(modeName || '').trim().toLowerCase();
            if (m === 'sun') {
                this._modeOverride = 'sun';
                var nd = normalizeDirName(sunDirArg);
                if (nd) {
                    this._sunDirOverride = nd;
                } else if (!this._sunDirOverride) {
                    this._sunDirOverride = this.getBaseMapConfig().sunDir || 'north-east';
                }
            } else if (m === 'night') {
                this._modeOverride = 'night';
            } else if (m === 'dark') {
                this._modeOverride = 'dark';
            }
        },

        resetMapLighting: function() {
            this._modeOverride = null;
            this._sunDirOverride = null;
        },

        setEventLight: function(eventId, intensity, radius, flickerArg) {
            var id = Number(eventId);
            if (!id) return;
            var inten = Math.floor(clamp(Number(intensity), 0, 4));
            var rad = (radius !== undefined && radius !== null && String(radius) !== '')
                ? Math.floor(clamp(Number(radius), 0, 4))
                : inten;
            var flk = parseFlickerFlag(flickerArg, DEFAULT_FLICKER);
            this._eventOverrides[id] = { intensity: inten, radius: rad, flicker: flk };
        },

        clearEventLight: function(eventId) {
            var id = Number(eventId);
            if (id && this._eventOverrides[id]) {
                delete this._eventOverrides[id];
            }
        },

        getEventLightSpec: function(event) {
            var id = getEventIdSafe(event);
            if (!id) return null;
            var ov = this._eventOverrides[id];
            if (ov) {
                return { intensity: ov.intensity, radius: ov.radius, flicker: ov.flicker };
            }
            var evData = event.event ? event.event() : null;
            var note = evData && evData.note ? evData.note : '';
            return parseEventLightTag(note);
        },

        setPlayerLight: function(active, intensity, radius, flickerArg) {
            var isOn = !!active;
            var current = this.getPlayerLightSpec();
            var inten = (intensity !== undefined && intensity !== null && String(intensity) !== '')
                ? Math.floor(clamp(Number(intensity), 0, 4))
                : (current.intensity || PLAYER_LIGHT_DEF_INTENSITY);
            var rad = (radius !== undefined && radius !== null && String(radius) !== '')
                ? Math.floor(clamp(Number(radius), 0, 4))
                : (current.radius || PLAYER_LIGHT_DEF_RADIUS);
            var flk = parseFlickerFlag(flickerArg, current.flicker);
            this._playerLightOverride = {
                active: isOn,
                level: inten,
                intensity: inten,
                radius: rad,
                flicker: flk
            };
        },

        getPlayerLightSpec: function() {
            var mode = this.getMode();
            var defaultActive = PLAYER_LIGHT_AUTO_NIGHT && (mode === 'night' || mode === 'dark');
            if (this._playerLightOverride) {
                return {
                    active: this._playerLightOverride.active,
                    intensity: this._playerLightOverride.intensity,
                    radius: this._playerLightOverride.radius,
                    flicker: this._playerLightOverride.flicker
                };
            }
            return {
                active: defaultActive,
                intensity: PLAYER_LIGHT_DEF_INTENSITY,
                radius: PLAYER_LIGHT_DEF_RADIUS,
                flicker: DEFAULT_FLICKER
            };
        },

        computeFlickerFactor: function(enabled, seed) {
            if (!enabled) return 1.0;
            var t = this._tick * 0.14 + (seed || 0) * 1.7;
            var wave = Math.sin(t) * 0.65 + Math.sin(t * 2.3 + 0.8) * 0.35;
            return 1.0 + wave * 0.045;
        },

        getActiveLights: function() {
            var lights = [];
            if (!$gameMap) return lights;
            var tw = $gameMap.tileWidth();
            var th = $gameMap.tileHeight();

            var events = $gameMap.events();
            for (var i = 0; i < events.length; i++) {
                var ev = events[i];
                if (!ev || ev._erased) continue;
                var spec = this.getEventLightSpec(ev);
                if (spec && spec.intensity > 0 && spec.radius > 0) {
                    var baseRadiusTiles = LIGHT_RADIUS_TILES[spec.radius] || 0;
                    var evId = getEventIdSafe(ev);
                    var fMult = this.computeFlickerFactor(spec.flicker, evId);
                    lights.push({
                        cacheKey: 'ev_' + evId + '_' + spec.radius,
                        source: ev,
                        isPlayer: false,
                        intensity: spec.intensity,
                        radiusTier: spec.radius,
                        radiusPx: baseRadiusTiles * tw * fMult,
                        radiusTiles: baseRadiusTiles * fMult,
                        strength: spec.intensity / 4,
                        worldX: (ev._realX + 0.5) * tw,
                        worldY: (ev._realY + 0.5) * th
                    });
                }
            }

            if ($gamePlayer && !$gamePlayer.isTransparent()) {
                var pSpec = this.getPlayerLightSpec();
                if (pSpec.active && pSpec.intensity > 0 && pSpec.radius > 0) {
                    var pRadiusTiles = LIGHT_RADIUS_TILES[pSpec.radius] || 0;
                    var pFlicker = this.computeFlickerFactor(pSpec.flicker, 999);
                    lights.push({
                        cacheKey: 'player_' + pSpec.radius,
                        source: $gamePlayer,
                        isPlayer: true,
                        intensity: pSpec.intensity,
                        radiusTier: pSpec.radius,
                        radiusPx: pRadiusTiles * tw * pFlicker,
                        radiusTiles: pRadiusTiles * pFlicker,
                        strength: pSpec.intensity / 4,
                        worldX: ($gamePlayer._realX + 0.5) * tw,
                        worldY: ($gamePlayer._realY + 0.5) * th
                    });
                }
            }

            return lights;
        }
    };

    //-------------------------------------------------------------------------
    // Plugin Commands
    //-------------------------------------------------------------------------
    var _Game_Interpreter_pluginCommand = Game_Interpreter.prototype.pluginCommand;
    Game_Interpreter.prototype.pluginCommand = function(command, args) {
        _Game_Interpreter_pluginCommand.call(this, command, args);
        var cmd = String(command || '').toLowerCase();

        if (cmd === 'setmaplighting') {
            var mode = args[0];
            var dirArg = args.slice(1).join('-');
            LightingManager.setMapLighting(mode, dirArg);
        } else if (cmd === 'resetmaplighting') {
            LightingManager.resetMapLighting();
        } else if (cmd === 'seteventlight') {
            LightingManager.setEventLight(args[0], args[1], args[2], args[3]);
        } else if (cmd === 'cleareventlight') {
            LightingManager.clearEventLight(args[0]);
        } else if (cmd === 'setplayerlight') {
            var stateStr = String(args[0] || '').toLowerCase();
            var active = (stateStr === 'on' || stateStr === 'true' || stateStr === '1');
            LightingManager.setPlayerLight(active, args[1], args[2], args[3]);
        }
    };

    //-------------------------------------------------------------------------
    // Game_Map Hook
    //-------------------------------------------------------------------------
    var _Game_Map_setup = Game_Map.prototype.setup;
    Game_Map.prototype.setup = function(mapId) {
        LightingManager.onMapSetup();
        _Game_Map_setup.call(this, mapId);
    };

    var _Game_Map_update = Game_Map.prototype.update;
    Game_Map.prototype.update = function(sceneActive) {
        _Game_Map_update.call(this, sceneActive);
        LightingManager.update();
    };

    //-------------------------------------------------------------------------
    // Sprite_Character: Primary Sun Shadow + Up to 2 Light Shadows
    //-------------------------------------------------------------------------
    function createSilhouetteSprite(opacity) {
        var s = new Sprite();
        s.anchor.x = 0.5;
        s.anchor.y = 1.0;
        if (typeof s.setBlendColor === 'function') {
            s.setBlendColor([0, 0, 0, 255]);
        }
        s.tint = 0x000000;
        s.opacity = opacity;
        s.visible = false;
        return s;
    }

    var _Sprite_Character_initMembers = Sprite_Character.prototype.initMembers;
    Sprite_Character.prototype.initMembers = function() {
        _Sprite_Character_initMembers.call(this);
        this._dlSunShadow = createSilhouetteSprite(PRIMARY_SHADOW_OPACITY);
        this._dlSecShadows = [
            createSilhouetteSprite(SECONDARY_SHADOW_OPACITY),
            createSilhouetteSprite(SECONDARY_SHADOW_OPACITY)
        ];
    };

    function ensureChildBehind(parent, child, refSprite) {
        if (!parent || !child) return;
        if (child.parent !== parent) {
            var idx = parent.children.indexOf(refSprite);
            if (idx >= 0) {
                parent.addChildAt(child, idx);
            } else {
                parent.addChild(child);
            }
        }
    }

    function applySilhouetteTransform(shadow, charSprite, dirVec, skewAmount, scaleYAmount, opacity) {
        shadow.visible = true;
        if (shadow.bitmap !== charSprite.bitmap) {
            shadow.bitmap = charSprite.bitmap;
        }
        if (charSprite._frame) {
            shadow.setFrame(charSprite._frame.x, charSprite._frame.y, charSprite._frame.width, charSprite._frame.height);
        }
        shadow.x = charSprite.x;
        shadow.y = charSprite.y;
        shadow.z = Math.max(0, (charSprite.z || 0) - 0.1);
        shadow.anchor.x = charSprite.anchor.x;
        shadow.anchor.y = charSprite.anchor.y;

        var leanX = (dirVec && dirVec.x !== 0) ? (dirVec.x > 0 ? 1 : -1) * skewAmount : 0;
        var leanY = (dirVec && dirVec.y !== 0) ? (dirVec.y > 0 ? 1 : -1) * (skewAmount * 0.25) : 0;

        shadow.scale.x = charSprite.scale.x;
        shadow.scale.y = charSprite.scale.y * scaleYAmount;
        if (shadow.skew) {
            shadow.skew.x = leanX;
            shadow.skew.y = leanY;
        }
        shadow.opacity = Math.max(0, Math.min(255, Math.round(opacity * (charSprite.opacity / 255))));
    }

    function isCharacterSpriteVisible(sprite, chara) {
        if (!sprite || !chara) return false;
        if (chara.isTransparent()) return false;
        if (!sprite.visible || sprite.opacity <= 0) return false;
        if (!sprite.bitmap || !sprite.bitmap.isReady()) return false;
        if (chara instanceof Game_Follower && !chara.isVisible()) return false;
        return true;
    }

    var _Sprite_Character_update = Sprite_Character.prototype.update;
    Sprite_Character.prototype.update = function() {
        _Sprite_Character_update.call(this);
        this._updateDynamicLightingShadows();
    };

    Sprite_Character.prototype._updateDynamicLightingShadows = function() {
        if (!this._dlSunShadow || !this._dlSecShadows) this.initMembers();

        var parent = this.parent;
        if (!parent) return;

        ensureChildBehind(parent, this._dlSecShadows[0], this);
        ensureChildBehind(parent, this._dlSecShadows[1], this);
        ensureChildBehind(parent, this._dlSunShadow, this);

        this._dlSunShadow.visible = false;
        this._dlSecShadows[0].visible = false;
        this._dlSecShadows[1].visible = false;

        var chara = this._character;
        if (!isCharacterSpriteVisible(this, chara) || !$gameMap) return;

        var mode = LightingManager.getMode();
        var tw = $gameMap.tileWidth();
        var th = $gameMap.tileHeight();
        var charWorldX = (chara._realX + 0.5) * tw;
        var charWorldY = (chara._realY + 1.0) * th;

        if (mode === 'sun') {
            var castDirName = LightingManager.getShadowCastDirection();
            var castVec = DIR_VECTORS[castDirName] || { x: -1, y: 1 };
            var sunFlickerMult = LightingManager.computeFlickerFactor(SUN_FLICKER, 7);
            var sunOp = Math.min(255, Math.round(PRIMARY_SHADOW_OPACITY * sunFlickerMult));
            applySilhouetteTransform(this._dlSunShadow, this, castVec, SHADOW_SKEW, SHADOW_SCALE_Y, sunOp);
        }

        var lights = LightingManager.getActiveLights();
        var lightCandidates = [];

        for (var i = 0; i < lights.length; i++) {
            var lt = lights[i];
            if (lt.source === chara) continue;
            var dx = charWorldX - lt.worldX;
            var dy = charWorldY - lt.worldY;
            var dist = Math.sqrt(dx * dx + dy * dy);
            if (dist > 1 && dist <= lt.radiusPx) {
                lightCandidates.push({
                    dist: dist,
                    vx: dx / dist,
                    vy: dy / dist,
                    strength: lt.strength
                });
            }
        }

        lightCandidates.sort(function(a, b) { return a.dist - b.dist; });
        var slots = Math.min(2, lightCandidates.length);

        for (var sIdx = 0; sIdx < slots; sIdx++) {
            var cand = lightCandidates[sIdx];
            var secOp = Math.round(SECONDARY_SHADOW_OPACITY * cand.strength);
            applySilhouetteTransform(
                this._dlSecShadows[sIdx],
                this,
                { x: cand.vx, y: cand.vy },
                SHADOW_SKEW * 0.75,
                SHADOW_SCALE_Y * 0.85,
                secOp
            );
        }
    };

    var _Sprite_Character_dispose = Sprite_Character.prototype.dispose;
    Sprite_Character.prototype.dispose = function() {
        var extra = [this._dlSunShadow];
        if (this._dlSecShadows) {
            extra.push(this._dlSecShadows[0], this._dlSecShadows[1]);
        }
        for (var i = 0; i < extra.length; i++) {
            var sp = extra[i];
            if (sp) {
                if (sp.parent) sp.parent.removeChild(sp);
                sp.destroy();
            }
        }
        this._dlSunShadow = null;
        this._dlSecShadows = null;
        _Sprite_Character_dispose.call(this);
    };

    //-------------------------------------------------------------------------
    // Spriteset_Map: Darkness / Shroud Mask & Ramp Occlusion Cutouts
    //-------------------------------------------------------------------------
    var _Spriteset_Map_createUpperLayer = Spriteset_Map.prototype.createUpperLayer;
    Spriteset_Map.prototype.createUpperLayer = function() {
        _Spriteset_Map_createUpperLayer.call(this);
        this._createLightingOverlay();
    };

    Spriteset_Map.prototype._createLightingOverlay = function() {
        if (this._dlOverlaySprite) return;
        var bmp = new Bitmap(Graphics.width, Graphics.height);
        var spr = new Sprite(bmp);
        spr.x = 0;
        spr.y = 0;
        spr.z = 8;
        this._dlOverlaySprite = spr;
        this._dlOverlayBitmap = bmp;
        this.addChild(spr);
    };

    var _Spriteset_Map_update = Spriteset_Map.prototype.update;
    Spriteset_Map.prototype.update = function() {
        _Spriteset_Map_update.call(this);
        this._updateLightingOverlay();
    };

    function drawLightCutoutPass(ctx, screenX, screenY, r, curve, modeScale, passStrength, rays, dispX, dispY, useSoftReach) {
        if (passStrength <= 0.001 || !rays || rays.length < 3) return;

        var s0   = Math.min(1, curve.peakCut * modeScale * passStrength);
        var sMid = Math.min(1, curve.midAlpha * modeScale * passStrength);
        var sOut = Math.min(1, curve.outerAlpha * modeScale * passStrength);

        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';

        ctx.beginPath();
        var p0x = (useSoftReach ? rays[0].fullX : rays[0].clearX) - dispX;
        var p0y = (useSoftReach ? rays[0].fullY : rays[0].clearY) - dispY;
        ctx.moveTo(p0x, p0y);
        for (var pIdx = 1; pIdx < rays.length; pIdx++) {
            var px = (useSoftReach ? rays[pIdx].fullX : rays[pIdx].clearX) - dispX;
            var py = (useSoftReach ? rays[pIdx].fullY : rays[pIdx].clearY) - dispY;
            ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.clip();

        var grad = ctx.createRadialGradient(screenX, screenY, r * 0.03, screenX, screenY, r);
        grad.addColorStop(0.00, 'rgba(0, 0, 0, ' + s0.toFixed(3) + ')');
        grad.addColorStop(curve.midStop, 'rgba(0, 0, 0, ' + sMid.toFixed(3) + ')');
        grad.addColorStop(curve.outerStop, 'rgba(0, 0, 0, ' + sOut.toFixed(3) + ')');
        grad.addColorStop(1.00, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(screenX, screenY, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    Spriteset_Map.prototype._updateLightingOverlay = function() {
        if (!this._dlOverlaySprite || !this._dlOverlayBitmap || !$gameMap) return;

        var mode = LightingManager.getMode();
        var bmp = this._dlOverlayBitmap;
        var spr = this._dlOverlaySprite;

        if (bmp.width !== Graphics.width || bmp.height !== Graphics.height) {
            if (bmp.dispose) bmp.dispose();
            bmp = new Bitmap(Graphics.width, Graphics.height);
            this._dlOverlayBitmap = bmp;
            spr.bitmap = bmp;
        }

        var zoom = (this.scale && this.scale.x) ? this.scale.x : 1;
        spr.scale.x = 1 / zoom;
        spr.scale.y = 1 / zoom;
        spr.x = -this.x / zoom;
        spr.y = -this.y / zoom;

        var ctx = bmp._context;
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.clearRect(0, 0, bmp.width, bmp.height);

        if (mode === 'sun') {
            if (SUN_FLICKER) {
                var sf = LightingManager.computeFlickerFactor(true, 11);
                var delta = (1.0 - sf) * 0.25;
                if (delta > 0.002) {
                    ctx.fillStyle = 'rgba(0, 0, 0, ' + delta.toFixed(3) + ')';
                    ctx.fillRect(0, 0, bmp.width, bmp.height);
                }
            }
            ctx.restore();
            if (bmp._setDirty) bmp._setDirty();
            return;
        }

        if (mode === 'dark') {
            ctx.fillStyle = 'rgba(0, 0, 0, ' + DARK_SHROUD_ALPHA.toFixed(3) + ')';
            ctx.fillRect(0, 0, bmp.width, bmp.height);
        } else {
            ctx.fillStyle = 'rgba(0, 0, 0, ' + NIGHT_DARKNESS_ALPHA.toFixed(3) + ')';
            ctx.fillRect(0, 0, bmp.width, bmp.height);
        }

        var lights = LightingManager.getActiveLights();
        var tw = $gameMap.tileWidth();
        var th = $gameMap.tileHeight();
        var dispX = $gameMap.displayX() * tw;
        var dispY = $gameMap.displayY() * th;

        for (var i = 0; i < lights.length; i++) {
            var lt = lights[i];
            if (lt.radiusPx <= 0 || lt.intensity <= 0) continue;

            var screenX = lt.worldX - dispX;
            var screenY = lt.worldY - dispY;
            var r = lt.radiusPx;
            var curve = LIGHT_INTENSITY_CURVE[lt.intensity] || LIGHT_INTENSITY_CURVE[3];
            var modeScale = mode === 'dark' ? 1.0 : 0.75;

            if (ENABLE_REGION_RAYCAST) {
                var rays = LightingManager.getCachedPolygon(lt.cacheKey, lt.worldX, lt.worldY, r);
                // Pass 1: Full cutout strength up to the clear boundary
                drawLightCutoutPass(ctx, screenX, screenY, r, curve, modeScale, 1.0, rays, dispX, dispY, false);

                // Pass 2: Progressive ramp / occluded cutout per ray sector
                var avgRampPass = 0;
                var rampCount = 0;
                for (var rI = 0; rI < rays.length; rI++) {
                    if (rays[rI].occluded || rays[rI].rampBlock > 0) {
                        avgRampPass += rays[rI].effectivePass;
                        rampCount++;
                    }
                }
                if (rampCount > 0) {
                    var passStrength = avgRampPass / rampCount;
                    if (passStrength > 0.001) {
                        drawLightCutoutPass(ctx, screenX, screenY, r, curve, modeScale, passStrength, rays, dispX, dispY, true);
                    }
                }
            } else {
                var s0 = Math.min(1, curve.peakCut * modeScale);
                var sMid = Math.min(1, curve.midAlpha * modeScale);
                var sOut = Math.min(1, curve.outerAlpha * modeScale);

                ctx.save();
                ctx.globalCompositeOperation = 'destination-out';
                var grad = ctx.createRadialGradient(screenX, screenY, r * 0.03, screenX, screenY, r);
                grad.addColorStop(0.00, 'rgba(0, 0, 0, ' + s0.toFixed(3) + ')');
                grad.addColorStop(curve.midStop, 'rgba(0, 0, 0, ' + sMid.toFixed(3) + ')');
                grad.addColorStop(curve.outerStop, 'rgba(0, 0, 0, ' + sOut.toFixed(3) + ')');
                grad.addColorStop(1.00, 'rgba(0, 0, 0, 0)');
                ctx.fillStyle = grad;
                ctx.beginPath();
                ctx.arc(screenX, screenY, r, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }
        }

        ctx.restore();
        if (bmp._setDirty) bmp._setDirty();
    };

})();