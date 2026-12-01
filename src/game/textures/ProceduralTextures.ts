import Phaser from 'phaser';
import {
  CHARACTER_HEIGHT,
  CHARACTER_WIDTH,
  PALETTE,
  TILE_SIZE,
} from '../constants';
import { Direction4 } from '../types';

const BASE_CHAR_W = 16;

function createPixelCanvas(
  scene: Phaser.Scene,
  key: string,
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void
): void {
  if (scene.textures.exists(key)) {
    return;
  }
  const canvasTexture = scene.textures.createCanvas(key, width, height);
  if (!canvasTexture) {
    return;
  }
  const ctx = canvasTexture.getContext();
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, width, height);
  draw(ctx);
  canvasTexture.refresh();
}

/**
 * Helper for proportional 2x procedural placeholders (16px art -> 32px canvas)
 * when a custom PNG is not provided in `/assets/sprites/manifest.json`.
 */
function createScaled16Canvas(
  scene: Phaser.Scene,
  key: string,
  baseWidth: number,
  baseHeight: number,
  draw: (ctx: CanvasRenderingContext2D) => void
): void {
  createPixelCanvas(scene, key, baseWidth * 2, baseHeight * 2, (ctx) => {
    ctx.save();
    ctx.scale(2, 2);
    draw(ctx);
    ctx.restore();
  });
}

function px(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function generateTerrainTiles(scene: Phaser.Scene): void {
  // 4 calm, low-noise grass variations (32x32)
  for (let v = 0; v < 4; v++) {
    createScaled16Canvas(scene, `tile-grass-${v}`, 16, 16, (ctx) => {
      px(ctx, 0, 0, 16, 16, PALETTE.grassMid);

      if (v === 0) {
        px(ctx, 3, 4, 2, 1, PALETTE.grassDark);
        px(ctx, 11, 11, 2, 1, PALETTE.grassLight);
      } else if (v === 1) {
        px(ctx, 5, 6, 1, 2, PALETTE.grassLight);
        px(ctx, 7, 7, 1, 1, PALETTE.grassDry);
        px(ctx, 12, 3, 2, 1, PALETTE.grassDark);
      } else if (v === 2) {
        px(ctx, 2, 11, 2, 1, PALETTE.grassDark);
        px(ctx, 10, 4, 1, 2, PALETTE.grassLight);
        px(ctx, 11, 5, 1, 1, PALETTE.grassDry);
      } else {
        px(ctx, 4, 3, 1, 2, PALETTE.grassDry);
        px(ctx, 9, 12, 2, 1, PALETTE.grassDark);
        px(ctx, 13, 8, 1, 1, PALETTE.grassLight);
      }
    });
  }

  // 4 calm sand variations (32x32)
  for (let v = 0; v < 4; v++) {
    createScaled16Canvas(scene, `tile-sand-${v}`, 16, 16, (ctx) => {
      px(ctx, 0, 0, 16, 16, PALETTE.sandMid);

      if (v === 0) {
        px(ctx, 3, 5, 4, 1, PALETTE.sandLight);
        px(ctx, 10, 12, 3, 1, PALETTE.sandDark);
      } else if (v === 1) {
        px(ctx, 2, 10, 3, 1, PALETTE.sandDark);
        px(ctx, 9, 3, 3, 1, PALETTE.sandLight);
        px(ctx, 12, 9, 1, 1, PALETTE.sandWet);
      } else if (v === 2) {
        px(ctx, 5, 4, 2, 1, PALETTE.sandDark);
        px(ctx, 1, 13, 4, 1, PALETTE.sandLight);
        px(ctx, 11, 6, 1, 1, PALETTE.sandWet);
      } else {
        px(ctx, 4, 9, 3, 1, PALETTE.sandLight);
        px(ctx, 9, 12, 2, 1, PALETTE.sandWet);
        px(ctx, 2, 3, 2, 1, PALETTE.sandDark);
      }
    });
  }

  // 4 subtle water animation frames (32x32)
  for (let f = 0; f < 4; f++) {
    createScaled16Canvas(scene, `tile-water-${f}`, 16, 16, (ctx) => {
      px(ctx, 0, 0, 16, 16, PALETTE.waterMid);

      const shift = f;
      const yShift = f === 1 ? 1 : f === 3 ? -1 : 0;

      px(ctx, (2 + shift * 2) % 13, 4 + yShift, 3, 1, PALETTE.waterShallow);
      px(ctx, (9 + shift) % 12, 11, 3, 1, PALETTE.waterDeep);
      px(ctx, (4 + shift * 2) % 13, 9, 2, 1, PALETTE.waterRipple);
      px(ctx, (10 + shift) % 13, 3, 2, 1, PALETTE.waterDeep);
    });
  }

  // Grass-over-sand edge transitions (32x32)
  createScaled16Canvas(scene, 'edge-grass-n', 16, 16, (ctx) => {
    px(ctx, 0, 0, 16, 2, PALETTE.grassMid);
    px(ctx, 1, 2, 3, 1, PALETTE.grassDark);
    px(ctx, 6, 2, 2, 1, PALETTE.grassMid);
    px(ctx, 11, 2, 4, 1, PALETTE.grassDark);
    px(ctx, 2, 3, 1, 1, PALETTE.grassLight);
    px(ctx, 12, 3, 1, 1, PALETTE.grassMid);
  });

  createScaled16Canvas(scene, 'edge-grass-s', 16, 16, (ctx) => {
    px(ctx, 0, 14, 16, 2, PALETTE.grassMid);
    px(ctx, 2, 13, 3, 1, PALETTE.grassDark);
    px(ctx, 8, 13, 3, 1, PALETTE.grassLight);
    px(ctx, 13, 13, 2, 1, PALETTE.grassMid);
  });

  createScaled16Canvas(scene, 'edge-grass-w', 16, 16, (ctx) => {
    px(ctx, 0, 0, 2, 16, PALETTE.grassMid);
    px(ctx, 2, 2, 1, 3, PALETTE.grassDark);
    px(ctx, 2, 8, 1, 2, PALETTE.grassLight);
    px(ctx, 2, 12, 1, 3, PALETTE.grassDark);
  });

  createScaled16Canvas(scene, 'edge-grass-e', 16, 16, (ctx) => {
    px(ctx, 14, 0, 2, 16, PALETTE.grassMid);
    px(ctx, 13, 1, 1, 3, PALETTE.grassDark);
    px(ctx, 13, 7, 1, 3, PALETTE.grassLight);
    px(ctx, 13, 12, 1, 2, PALETTE.grassDark);
  });

  // Shoreline water edges (32x32)
  createScaled16Canvas(scene, 'edge-shore-n', 16, 16, (ctx) => {
    px(ctx, 0, 0, 16, 1, PALETTE.sandWet);
    px(ctx, 0, 1, 16, 1, PALETTE.waterShallow);
    px(ctx, 2, 2, 4, 1, PALETTE.waterRipple);
    px(ctx, 10, 2, 3, 1, PALETTE.waterRipple);
  });

  createScaled16Canvas(scene, 'edge-shore-s', 16, 16, (ctx) => {
    px(ctx, 0, 15, 16, 1, PALETTE.sandWet);
    px(ctx, 0, 14, 16, 1, PALETTE.waterShallow);
    px(ctx, 3, 13, 3, 1, PALETTE.waterRipple);
    px(ctx, 11, 13, 3, 1, PALETTE.waterRipple);
  });

  createScaled16Canvas(scene, 'edge-shore-w', 16, 16, (ctx) => {
    px(ctx, 0, 0, 1, 16, PALETTE.sandWet);
    px(ctx, 1, 0, 1, 16, PALETTE.waterShallow);
    px(ctx, 2, 3, 1, 3, PALETTE.waterRipple);
    px(ctx, 2, 10, 1, 3, PALETTE.waterRipple);
  });

  createScaled16Canvas(scene, 'edge-shore-e', 16, 16, (ctx) => {
    px(ctx, 15, 0, 1, 16, PALETTE.sandWet);
    px(ctx, 14, 0, 1, 16, PALETTE.waterShallow);
    px(ctx, 13, 2, 1, 3, PALETTE.waterRipple);
    px(ctx, 13, 9, 1, 3, PALETTE.waterRipple);
  });
}

function generateTreeTextures(scene: Phaser.Scene): void {
  // 3 Tree Trunk variations (36x40)
  createScaled16Canvas(scene, 'tree-trunk-0', 18, 20, (ctx) => {
    px(ctx, 3, 15, 13, 4, PALETTE.shadowEarth);
    px(ctx, 5, 14, 10, 5, PALETTE.shadowEarth);

    px(ctx, 6, 3, 6, 14, PALETTE.barkOutline);
    px(ctx, 7, 3, 4, 13, PALETTE.barkMid);
    px(ctx, 7, 4, 1, 11, PALETTE.barkLight);
    px(ctx, 10, 4, 1, 11, PALETTE.barkDark);

    px(ctx, 5, 15, 2, 2, PALETTE.barkOutline);
    px(ctx, 6, 15, 1, 1, PALETTE.barkMid);
    px(ctx, 11, 15, 2, 2, PALETTE.barkOutline);
    px(ctx, 11, 15, 1, 1, PALETTE.barkDark);
  });

  createScaled16Canvas(scene, 'tree-trunk-1', 18, 20, (ctx) => {
    px(ctx, 4, 15, 12, 4, PALETTE.shadowEarth);
    px(ctx, 6, 14, 9, 5, PALETTE.shadowEarth);

    px(ctx, 7, 2, 5, 8, PALETTE.barkOutline);
    px(ctx, 8, 3, 3, 7, PALETTE.barkMid);
    px(ctx, 8, 3, 1, 6, PALETTE.barkLight);

    px(ctx, 6, 9, 6, 8, PALETTE.barkOutline);
    px(ctx, 7, 9, 4, 7, PALETTE.barkMid);
    px(ctx, 7, 10, 1, 6, PALETTE.barkLight);
    px(ctx, 10, 10, 1, 6, PALETTE.barkDark);

    px(ctx, 4, 7, 3, 2, PALETTE.barkOutline);
    px(ctx, 5, 7, 2, 1, PALETTE.barkLight);

    px(ctx, 5, 15, 2, 2, PALETTE.barkOutline);
    px(ctx, 11, 15, 2, 2, PALETTE.barkOutline);
  });

  createScaled16Canvas(scene, 'tree-trunk-2', 18, 20, (ctx) => {
    px(ctx, 4, 15, 11, 4, PALETTE.shadowEarth);
    px(ctx, 6, 14, 8, 5, PALETTE.shadowEarth);

    px(ctx, 7, 1, 4, 16, PALETTE.barkOutline);
    px(ctx, 8, 2, 2, 14, PALETTE.barkMid);
    px(ctx, 8, 2, 1, 13, PALETTE.barkLight);
    px(ctx, 9, 5, 1, 10, PALETTE.barkDark);

    px(ctx, 6, 15, 6, 2, PALETTE.barkOutline);
    px(ctx, 7, 15, 4, 1, PALETTE.barkDark);
  });

  // 3 Tree Canopy variations (68x64)
  createScaled16Canvas(scene, 'tree-canopy-0', 34, 32, (ctx) => {
    px(ctx, 9, 2, 16, 25, PALETTE.outlineDark);
    px(ctx, 5, 5, 24, 19, PALETTE.outlineDark);
    px(ctx, 3, 9, 28, 12, PALETTE.outlineDark);

    px(ctx, 6, 6, 22, 18, PALETTE.canopyDark);
    px(ctx, 4, 10, 26, 10, PALETTE.canopyDark);
    px(ctx, 10, 3, 14, 22, PALETTE.canopyDark);

    px(ctx, 7, 5, 19, 15, PALETTE.canopyMid);
    px(ctx, 5, 9, 23, 9, PALETTE.canopyMid);
    px(ctx, 10, 3, 13, 16, PALETTE.canopyMid);

    px(ctx, 9, 4, 11, 7, PALETTE.canopyLight);
    px(ctx, 6, 9, 8, 6, PALETTE.canopyLight);
    px(ctx, 18, 9, 7, 5, PALETTE.canopyLight);

    px(ctx, 10, 5, 6, 3, PALETTE.canopyHighlight);
    px(ctx, 7, 10, 4, 2, PALETTE.canopyHighlight);
    px(ctx, 19, 10, 3, 2, PALETTE.canopyHighlight);
  });

  createScaled16Canvas(scene, 'tree-canopy-1', 34, 32, (ctx) => {
    px(ctx, 3, 8, 16, 15, PALETTE.outlineDark);
    px(ctx, 2, 11, 18, 10, PALETTE.outlineDark);
    px(ctx, 13, 3, 17, 18, PALETTE.outlineDark);
    px(ctx, 11, 6, 20, 14, PALETTE.outlineDark);

    px(ctx, 4, 10, 15, 12, PALETTE.canopyDark);
    px(ctx, 13, 5, 17, 15, PALETTE.canopyDark);

    px(ctx, 4, 9, 14, 10, PALETTE.canopyMid);
    px(ctx, 14, 4, 14, 13, PALETTE.canopyMid);

    px(ctx, 5, 9, 8, 5, PALETTE.canopyLight);
    px(ctx, 15, 4, 9, 6, PALETTE.canopyLight);
    px(ctx, 6, 10, 4, 2, PALETTE.canopyHighlight);
    px(ctx, 16, 5, 5, 3, PALETTE.canopyHighlight);
  });

  createScaled16Canvas(scene, 'tree-canopy-2', 34, 32, (ctx) => {
    px(ctx, 13, 2, 8, 7, PALETTE.outlineDark);
    px(ctx, 11, 5, 12, 6, PALETTE.outlineDark);
    px(ctx, 8, 10, 18, 8, PALETTE.outlineDark);
    px(ctx, 6, 13, 22, 6, PALETTE.outlineDark);
    px(ctx, 5, 17, 24, 9, PALETTE.outlineDark);
    px(ctx, 4, 20, 26, 5, PALETTE.outlineDark);

    px(ctx, 12, 4, 10, 6, PALETTE.canopyDark);
    px(ctx, 7, 12, 20, 6, PALETTE.canopyDark);
    px(ctx, 5, 19, 24, 6, PALETTE.canopyDark);

    px(ctx, 13, 3, 7, 5, PALETTE.canopyMid);
    px(ctx, 9, 11, 15, 5, PALETTE.canopyMid);
    px(ctx, 7, 18, 19, 5, PALETTE.canopyMid);

    px(ctx, 13, 3, 4, 4, PALETTE.canopyLight);
    px(ctx, 9, 11, 7, 4, PALETTE.canopyLight);
    px(ctx, 7, 18, 9, 4, PALETTE.canopyLight);
    px(ctx, 14, 4, 2, 2, PALETTE.canopyHighlight);
    px(ctx, 10, 12, 4, 2, PALETTE.canopyHighlight);
    px(ctx, 8, 19, 5, 2, PALETTE.canopyHighlight);
  });
}

function generateRockTextures(scene: Phaser.Scene): void {
  createScaled16Canvas(scene, 'rock-0', 16, 14, (ctx) => {
    px(ctx, 3, 9, 11, 4, PALETTE.shadowEarth);
    px(ctx, 3, 4, 10, 7, PALETTE.outlineDark);
    px(ctx, 2, 6, 12, 4, PALETTE.outlineDark);
    px(ctx, 4, 5, 8, 5, PALETTE.rockDark);
    px(ctx, 3, 6, 9, 3, PALETTE.rockMid);
    px(ctx, 4, 5, 6, 3, PALETTE.rockMid);
    px(ctx, 5, 5, 4, 2, PALETTE.rockLight);
  });

  createScaled16Canvas(scene, 'rock-1', 18, 16, (ctx) => {
    px(ctx, 3, 11, 13, 4, PALETTE.shadowEarth);
    px(ctx, 4, 4, 10, 9, PALETTE.outlineDark);
    px(ctx, 2, 7, 14, 5, PALETTE.outlineDark);
    px(ctx, 5, 5, 8, 7, PALETTE.rockDark);
    px(ctx, 3, 8, 12, 3, PALETTE.rockDark);
    px(ctx, 4, 6, 9, 4, PALETTE.rockMid);
    px(ctx, 5, 5, 6, 2, PALETTE.rockLight);
    px(ctx, 10, 8, 3, 2, PALETTE.grassDark);
    px(ctx, 10, 8, 2, 1, PALETTE.grassMid);
  });

  createScaled16Canvas(scene, 'rock-2', 22, 18, (ctx) => {
    px(ctx, 2, 12, 18, 5, PALETTE.shadowEarth);
    px(ctx, 3, 4, 12, 10, PALETTE.outlineDark);
    px(ctx, 2, 7, 14, 6, PALETTE.outlineDark);
    px(ctx, 13, 8, 7, 6, PALETTE.outlineDark);

    px(ctx, 4, 5, 10, 8, PALETTE.rockDark);
    px(ctx, 3, 8, 12, 4, PALETTE.rockDark);
    px(ctx, 4, 6, 8, 5, PALETTE.rockMid);
    px(ctx, 5, 6, 5, 3, PALETTE.rockLight);

    px(ctx, 14, 9, 5, 4, PALETTE.rockDark);
    px(ctx, 14, 9, 4, 2, PALETTE.rockMid);
    px(ctx, 15, 9, 2, 1, PALETTE.rockLight);
  });
}

function drawCharacterFrame(
  ctx: CanvasRenderingContext2D,
  dir: Direction4,
  frame: 'idle' | 0 | 1 | 2 | 3
): void {
  const headBob = frame === 1 || frame === 3 ? -1 : 0;

  px(ctx, 4, 21, 8, 2, PALETTE.shadowEarth);
  px(ctx, 5, 20, 6, 3, PALETTE.shadowEarth);

  if (dir === 'down') {
    const leftFootY = frame === 0 ? 20 : frame === 2 ? 19 : 20;
    const rightFootY = frame === 2 ? 20 : frame === 0 ? 19 : 20;

    px(ctx, 4, 16, 4, leftFootY - 13, PALETTE.outlineDark);
    px(ctx, 5, 16, 2, leftFootY - 15, PALETTE.trousers);
    px(ctx, 5, leftFootY, 2, 2, PALETTE.barkOutline);

    px(ctx, 8, 16, 4, rightFootY - 13, PALETTE.outlineDark);
    px(ctx, 9, 16, 2, rightFootY - 15, PALETTE.trousers);
    px(ctx, 9, rightFootY, 2, 2, PALETTE.barkOutline);

    px(ctx, 5, 16, 6, 2, PALETTE.trousers);

    const torsoTop = 10 + headBob;
    const torsoHeight = 17 - torsoTop;
    px(ctx, 4, torsoTop, 8, torsoHeight, PALETTE.outlineDark);
    px(ctx, 5, torsoTop, 6, torsoHeight - 1, PALETTE.jacketLight);
    px(ctx, 9, torsoTop + 1, 2, torsoHeight - 2, PALETTE.jacketDark);
    px(ctx, 7, torsoTop, 2, 4, PALETTE.shirtLight);
    px(ctx, 5, torsoTop, 6, 2, PALETTE.scarfAccent);
    px(ctx, 7, torsoTop, 2, 2, PALETTE.shirtLight);

    const leftArmDrop = frame === 0 ? 1 : 0;
    const rightArmDrop = frame === 2 ? 1 : 0;

    px(ctx, 3, torsoTop + 1 + leftArmDrop, 2, 5, PALETTE.outlineDark);
    px(ctx, 4, torsoTop + 1 + leftArmDrop, 1, 3, PALETTE.jacketLight);
    px(ctx, 4, torsoTop + 4 + leftArmDrop, 1, 1, PALETTE.skinLight);

    px(ctx, 11, torsoTop + 1 + rightArmDrop, 2, 5, PALETTE.outlineDark);
    px(ctx, 11, torsoTop + 1 + rightArmDrop, 1, 3, PALETTE.jacketDark);
    px(ctx, 11, torsoTop + 4 + rightArmDrop, 1, 1, PALETTE.skinShadow);

    px(ctx, 4, 2 + headBob, 8, 8, PALETTE.outlineDark);
    px(ctx, 5, 3 + headBob, 6, 6, PALETTE.skinLight);
    px(ctx, 5, 2 + headBob, 6, 3, PALETTE.barkDark);
    px(ctx, 5, 5 + headBob, 1, 1, PALETTE.barkDark);
    px(ctx, 10, 5 + headBob, 1, 1, PALETTE.barkDark);
    px(ctx, 6, 6 + headBob, 1, 1, PALETTE.outlineDark);
    px(ctx, 9, 6 + headBob, 1, 1, PALETTE.outlineDark);
    px(ctx, 5, 8 + headBob, 6, 1, PALETTE.skinShadow);
  } else if (dir === 'up') {
    const leftFootY = frame === 0 ? 20 : frame === 2 ? 19 : 20;
    const rightFootY = frame === 2 ? 20 : frame === 0 ? 19 : 20;

    px(ctx, 4, 16, 4, leftFootY - 13, PALETTE.outlineDark);
    px(ctx, 5, 16, 2, leftFootY - 15, PALETTE.trousers);
    px(ctx, 5, leftFootY, 2, 2, PALETTE.barkOutline);

    px(ctx, 8, 16, 4, rightFootY - 13, PALETTE.outlineDark);
    px(ctx, 9, 16, 2, rightFootY - 15, PALETTE.trousers);
    px(ctx, 9, rightFootY, 2, 2, PALETTE.barkOutline);

    px(ctx, 5, 16, 6, 2, PALETTE.trousers);

    const torsoTop = 10 + headBob;
    const torsoHeight = 17 - torsoTop;
    px(ctx, 4, torsoTop, 8, torsoHeight, PALETTE.outlineDark);
    px(ctx, 5, torsoTop, 6, torsoHeight - 1, PALETTE.jacketDark);
    px(ctx, 5, torsoTop, 6, 2, PALETTE.scarfAccent);
    px(ctx, 5, torsoTop + 2, 6, 4, PALETTE.barkMid);
    px(ctx, 6, torsoTop + 2, 4, 1, PALETTE.barkLight);

    const leftArmDrop = frame === 0 ? 1 : 0;
    const rightArmDrop = frame === 2 ? 1 : 0;
    px(ctx, 3, torsoTop + 1 + leftArmDrop, 2, 5, PALETTE.outlineDark);
    px(ctx, 4, torsoTop + 1 + leftArmDrop, 1, 4, PALETTE.jacketLight);
    px(ctx, 11, torsoTop + 1 + rightArmDrop, 2, 5, PALETTE.outlineDark);
    px(ctx, 11, torsoTop + 1 + rightArmDrop, 1, 4, PALETTE.jacketDark);

    px(ctx, 4, 2 + headBob, 8, 8, PALETTE.outlineDark);
    px(ctx, 5, 3 + headBob, 6, 5, PALETTE.barkDark);
    px(ctx, 6, 8 + headBob, 4, 1, PALETTE.skinShadow);
  } else {
    const facingRight = dir === 'right';
    const flipX = (x: number, w = 1): number =>
      facingRight ? x : BASE_CHAR_W - x - w;

    type LegPose = {
      x: number;
      lift: number;
      trousers: string;
      boot: string;
    };

    let backLeg: LegPose;
    let frontLeg: LegPose;

    if (frame === 'idle') {
      backLeg = {
        x: 6,
        lift: 0,
        trousers: PALETTE.trousers,
        boot: PALETTE.barkOutline,
      };
      frontLeg = {
        x: 7,
        lift: 0,
        trousers: PALETTE.rockDark,
        boot: PALETTE.barkDark,
      };
    } else if (frame === 0) {
      backLeg = {
        x: 5,
        lift: 1,
        trousers: PALETTE.trousers,
        boot: PALETTE.barkOutline,
      };
      frontLeg = {
        x: 9,
        lift: 0,
        trousers: PALETTE.rockDark,
        boot: PALETTE.barkDark,
      };
    } else if (frame === 1) {
      frontLeg = {
        x: 6,
        lift: 0,
        trousers: PALETTE.rockDark,
        boot: PALETTE.barkDark,
      };
      backLeg = {
        x: 8,
        lift: 1,
        trousers: PALETTE.trousers,
        boot: PALETTE.barkOutline,
      };
    } else if (frame === 2) {
      frontLeg = {
        x: 5,
        lift: 1,
        trousers: PALETTE.rockDark,
        boot: PALETTE.barkDark,
      };
      backLeg = {
        x: 9,
        lift: 0,
        trousers: PALETTE.trousers,
        boot: PALETTE.barkOutline,
      };
    } else {
      backLeg = {
        x: 6,
        lift: 0,
        trousers: PALETTE.trousers,
        boot: PALETTE.barkOutline,
      };
      frontLeg = {
        x: 8,
        lift: 1,
        trousers: PALETTE.rockDark,
        boot: PALETTE.barkDark,
      };
    }

    const drawSideLeg = (pose: LegPose): void => {
      const footBottom = 22 - pose.lift;
      const legHeight = footBottom - 16;
      px(
        ctx,
        flipX(pose.x - 1, 4),
        16,
        4,
        legHeight + 1,
        PALETTE.outlineDark
      );
      px(ctx, flipX(pose.x, 2), 16, 2, legHeight - 2, pose.trousers);
      px(ctx, flipX(pose.x, 2), footBottom - 2, 2, 2, pose.boot);
    };

    if (frame === 1 || frame === 2) {
      drawSideLeg(frontLeg);
      drawSideLeg(backLeg);
    } else {
      drawSideLeg(backLeg);
      drawSideLeg(frontLeg);
    }

    px(ctx, flipX(6, 4), 16, 4, 2, PALETTE.rockDark);

    const torsoTop = 10 + headBob;
    const torsoHeight = 17 - torsoTop;
    px(ctx, flipX(3, 3), torsoTop + 1, 3, 5, PALETTE.outlineDark);
    px(ctx, flipX(4, 2), torsoTop + 2, 2, 3, PALETTE.barkMid);

    px(ctx, flipX(5, 6), torsoTop, 6, torsoHeight, PALETTE.outlineDark);
    px(ctx, flipX(6, 4), torsoTop, 4, torsoHeight - 1, PALETTE.jacketLight);
    px(ctx, flipX(6, 4), torsoTop, 4, 2, PALETTE.scarfAccent);
    px(ctx, flipX(9, 1), torsoTop + 2, 1, torsoHeight - 3, PALETTE.shirtLight);

    const armOffset = frame === 0 ? -1 : frame === 2 ? 1 : 0;
    px(ctx, flipX(7 + armOffset, 2), torsoTop + 2, 2, 4, PALETTE.jacketDark);
    px(ctx, flipX(7 + armOffset, 2), torsoTop + 5, 2, 1, PALETTE.skinLight);

    px(ctx, flipX(5, 7), 2 + headBob, 7, 8, PALETTE.outlineDark);
    px(ctx, flipX(6, 5), 3 + headBob, 5, 6, PALETTE.skinLight);
    px(ctx, flipX(5, 6), 2 + headBob, 6, 3, PALETTE.barkDark);
    px(ctx, flipX(5, 2), 5 + headBob, 2, 3, PALETTE.barkDark);
    px(ctx, flipX(9, 1), 6 + headBob, 1, 1, PALETTE.outlineDark);
    px(ctx, flipX(6, 4), 8 + headBob, 4, 1, PALETTE.skinShadow);
  }
}

function generateCharacterTextures(scene: Phaser.Scene): void {
  const directions: Direction4[] = ['down', 'up', 'left', 'right'];

  for (const dir of directions) {
    createPixelCanvas(
      scene,
      `char-${dir}-idle`,
      CHARACTER_WIDTH,
      CHARACTER_HEIGHT,
      (ctx) => {
        ctx.save();
        ctx.scale(2, 2);
        drawCharacterFrame(ctx, dir, 'idle');
        ctx.restore();
      }
    );

    const walkFrames: Array<0 | 1 | 2 | 3> = [0, 1, 2, 3];
    for (const frame of walkFrames) {
      createPixelCanvas(
        scene,
        `char-${dir}-walk-${frame}`,
        CHARACTER_WIDTH,
        CHARACTER_HEIGHT,
        (ctx) => {
          ctx.save();
          ctx.scale(2, 2);
          drawCharacterFrame(ctx, dir, frame);
          ctx.restore();
        }
      );
    }
  }
}

function generateHouseTextures(scene: Phaser.Scene): void {
  // 1. Wooden plank floor (32x32)
  createScaled16Canvas(scene, 'house-floor', 16, 16, (ctx) => {
    px(ctx, 0, 0, 16, 16, PALETTE.barkMid);
    px(ctx, 0, 3, 16, 1, PALETTE.barkDark);
    px(ctx, 0, 7, 16, 1, PALETTE.barkOutline);
    px(ctx, 0, 11, 16, 1, PALETTE.barkDark);
    px(ctx, 0, 15, 16, 1, PALETTE.barkOutline);
    px(ctx, 5, 0, 1, 3, PALETTE.barkDark);
    px(ctx, 11, 4, 1, 3, PALETTE.barkDark);
    px(ctx, 3, 8, 1, 3, PALETTE.barkDark);
    px(ctx, 13, 12, 1, 3, PALETTE.barkDark);
    px(ctx, 1, 1, 3, 1, PALETTE.barkLight);
    px(ctx, 6, 9, 4, 1, PALETTE.barkLight);
  });

  // 2. Standard perimeter wall (32x44, origin 0.5, 1)
  createScaled16Canvas(scene, 'house-wall', 16, 22, (ctx) => {
    px(ctx, 0, 0, 16, 6, PALETTE.barkOutline);
    px(ctx, 0, 1, 16, 4, PALETTE.barkLight);
    px(ctx, 0, 4, 16, 1, PALETTE.barkMid);

    px(ctx, 0, 6, 16, 16, PALETTE.barkDark);
    px(ctx, 1, 7, 6, 13, PALETTE.barkMid);
    px(ctx, 9, 7, 6, 13, PALETTE.barkMid);
    px(ctx, 0, 13, 16, 1, PALETTE.barkOutline);
    px(ctx, 0, 21, 16, 1, PALETTE.outlineDark);
  });

  // 2b. Internal divider wall (32x44, distinct lighter timber framing)
  createScaled16Canvas(scene, 'house-divider-wall', 16, 22, (ctx) => {
    px(ctx, 0, 0, 16, 5, PALETTE.barkOutline);
    px(ctx, 1, 1, 14, 3, PALETTE.jacketDark);
    px(ctx, 0, 5, 16, 17, PALETTE.barkDark);
    px(ctx, 1, 6, 14, 14, PALETTE.barkMid);
    px(ctx, 5, 6, 1, 14, PALETTE.barkDark);
    px(ctx, 11, 6, 1, 14, PALETTE.barkDark);
    px(ctx, 0, 21, 16, 1, PALETTE.outlineDark);
  });

  // 2c. High front exterior wall (32x44, shown when outside)
  createScaled16Canvas(scene, 'house-wall-front-high', 16, 22, (ctx) => {
    px(ctx, 0, 0, 16, 5, PALETTE.barkOutline);
    px(ctx, 0, 1, 16, 3, PALETTE.barkLight);
    px(ctx, 0, 5, 16, 15, PALETTE.barkDark);
    px(ctx, 0, 6, 16, 3, PALETTE.barkMid);
    px(ctx, 0, 10, 16, 3, PALETTE.barkMid);
    px(ctx, 0, 14, 16, 3, PALETTE.barkMid);
    px(ctx, 6, 6, 1, 3, PALETTE.barkDark);
    px(ctx, 11, 10, 1, 3, PALETTE.barkDark);
    px(ctx, 3, 14, 1, 3, PALETTE.barkDark);
    // Stone foundation plinth at base
    px(ctx, 0, 18, 16, 3, PALETTE.rockDark);
    px(ctx, 1, 19, 6, 1, PALETTE.rockMid);
    px(ctx, 9, 19, 5, 1, PALETTE.rockMid);
    px(ctx, 0, 21, 16, 1, PALETTE.outlineDark);
  });

  // 2d. Lowered front wall cutaway (32x44, shown when inside without changing collision)
  createScaled16Canvas(scene, 'house-wall-front-low', 16, 22, (ctx) => {
    // Upper 14 base units transparent so interior floor/player/items stay unobstructed
    px(ctx, 0, 14, 16, 4, PALETTE.barkOutline);
    px(ctx, 0, 15, 16, 2, PALETTE.barkLight);
    px(ctx, 0, 18, 16, 3, PALETTE.barkDark);
    px(ctx, 1, 18, 14, 2, PALETTE.barkMid);
    px(ctx, 0, 21, 16, 1, PALETTE.outlineDark);
  });

  // 3. Cabin window wall closed & open (32x44)
  createScaled16Canvas(scene, 'house-window', 16, 22, (ctx) => {
    px(ctx, 0, 0, 16, 6, PALETTE.barkOutline);
    px(ctx, 0, 1, 16, 4, PALETTE.barkLight);
    px(ctx, 0, 6, 16, 16, PALETTE.barkDark);
    px(ctx, 1, 16, 14, 5, PALETTE.barkMid);
    px(ctx, 0, 21, 16, 1, PALETTE.outlineDark);

    px(ctx, 2, 7, 12, 9, PALETTE.outlineDark);
    px(ctx, 3, 8, 10, 7, PALETTE.waterShallow);
    px(ctx, 4, 9, 3, 2, PALETTE.waterRipple);
    px(ctx, 9, 9, 3, 2, PALETTE.waterRipple);
    px(ctx, 7, 8, 2, 7, PALETTE.barkDark);
    px(ctx, 3, 11, 10, 1, PALETTE.barkDark);
    px(ctx, 2, 15, 12, 2, PALETTE.barkLight);
  });

  createScaled16Canvas(scene, 'house-window-open', 16, 22, (ctx) => {
    px(ctx, 0, 0, 16, 6, PALETTE.barkOutline);
    px(ctx, 0, 1, 16, 4, PALETTE.barkLight);
    px(ctx, 0, 6, 16, 16, PALETTE.barkDark);
    px(ctx, 1, 16, 14, 5, PALETTE.barkMid);
    px(ctx, 0, 21, 16, 1, PALETTE.outlineDark);

    px(ctx, 2, 6, 12, 10, PALETTE.outlineDark);
    px(ctx, 3, 7, 10, 8, PALETTE.shadowEarth);
    px(ctx, 3, 7, 10, 2, PALETTE.waterShallow);
    px(ctx, 3, 9, 10, 1, PALETTE.barkLight);
    px(ctx, 2, 15, 12, 2, PALETTE.barkLight);
  });

  // 4. Doorway threshold & door leaves (32x32 / 32x44)
  createScaled16Canvas(scene, 'house-door-threshold', 16, 16, (ctx) => {
    px(ctx, 0, 0, 16, 16, PALETTE.barkMid);
    px(ctx, 0, 0, 2, 16, PALETTE.barkDark);
    px(ctx, 14, 0, 2, 16, PALETTE.barkDark);
    px(ctx, 2, 4, 12, 1, PALETTE.barkLight);
    px(ctx, 2, 10, 12, 1, PALETTE.barkDark);
    px(ctx, 2, 14, 12, 2, PALETTE.barkOutline);
  });

  createScaled16Canvas(scene, 'house-door-leaf', 16, 22, (ctx) => {
    px(ctx, 0, 4, 4, 17, PALETTE.outlineDark);
    px(ctx, 1, 5, 2, 15, PALETTE.barkLight);
    px(ctx, 1, 12, 1, 1, PALETTE.shirtLight);
  });

  createScaled16Canvas(scene, 'house-door-closed', 16, 22, (ctx) => {
    px(ctx, 0, 0, 16, 5, PALETTE.barkOutline);
    px(ctx, 0, 1, 16, 3, PALETTE.barkLight);
    px(ctx, 0, 5, 16, 17, PALETTE.outlineDark);
    px(ctx, 1, 6, 14, 15, PALETTE.barkDark);
    px(ctx, 2, 7, 12, 13, PALETTE.barkMid);
    px(ctx, 6, 7, 1, 13, PALETTE.barkOutline);
    px(ctx, 10, 7, 1, 13, PALETTE.barkOutline);
    px(ctx, 2, 12, 12, 1, PALETTE.barkDark);
    px(ctx, 12, 13, 2, 2, PALETTE.shirtLight);
    px(ctx, 0, 21, 16, 1, PALETTE.outlineDark);
  });

  createScaled16Canvas(scene, 'house-internal-door-open', 16, 16, (ctx) => {
    px(ctx, 1, 0, 14, 4, PALETTE.outlineDark);
    px(ctx, 2, 1, 12, 2, PALETTE.barkLight);
    px(ctx, 12, 1, 1, 1, PALETTE.shirtLight);
  });

  createScaled16Canvas(scene, 'house-internal-door-closed', 16, 22, (ctx) => {
    px(ctx, 0, 0, 16, 6, PALETTE.barkOutline);
    px(ctx, 1, 1, 14, 4, PALETTE.barkLight);
    px(ctx, 0, 6, 16, 16, PALETTE.outlineDark);
    px(ctx, 1, 7, 14, 14, PALETTE.barkDark);
    px(ctx, 2, 8, 12, 12, PALETTE.barkMid);
    px(ctx, 7, 8, 1, 12, PALETTE.barkOutline);
    px(ctx, 3, 13, 2, 2, PALETTE.shirtLight);
  });

  // 4b. Low jumpable wooden fence (32x32)
  createScaled16Canvas(scene, 'prop-fence-h', 16, 16, (ctx) => {
    px(ctx, 0, 13, 16, 3, PALETTE.shadowEarth);
    px(ctx, 0, 6, 16, 3, PALETTE.outlineDark);
    px(ctx, 0, 7, 16, 1, PALETTE.barkLight);
    px(ctx, 0, 10, 16, 3, PALETTE.outlineDark);
    px(ctx, 0, 11, 16, 1, PALETTE.barkMid);
    px(ctx, 1, 3, 4, 12, PALETTE.outlineDark);
    px(ctx, 2, 4, 2, 10, PALETTE.barkMid);
    px(ctx, 2, 4, 2, 2, PALETTE.barkLight);
    px(ctx, 11, 3, 4, 12, PALETTE.outlineDark);
    px(ctx, 12, 4, 2, 10, PALETTE.barkMid);
    px(ctx, 12, 4, 2, 2, PALETTE.barkLight);
  });

  // 5. Porch wooden deck (32x32)
  createScaled16Canvas(scene, 'house-porch-floor', 16, 16, (ctx) => {
    px(ctx, 0, 0, 16, 16, PALETTE.barkDark);
    px(ctx, 1, 1, 14, 13, PALETTE.barkMid);
    px(ctx, 0, 4, 16, 1, PALETTE.barkOutline);
    px(ctx, 0, 9, 16, 1, PALETTE.barkOutline);
    px(ctx, 0, 14, 16, 2, PALETTE.shadowEarth);
    px(ctx, 4, 2, 3, 1, PALETTE.barkLight);
    px(ctx, 10, 6, 4, 1, PALETTE.barkLight);
  });

  // 6. Main Cabin Roof (360x228)
  const roofBaseW = 180;
  const roofBaseH = 114;
  createScaled16Canvas(scene, 'house-roof', roofBaseW, roofBaseH, (ctx) => {
    px(ctx, 0, 0, roofBaseW, roofBaseH, PALETTE.outlineDark);
    px(ctx, 2, 2, roofBaseW - 4, roofBaseH - 4, PALETTE.barkOutline);

    const ridgeY = Math.floor(roofBaseH / 2) - 4;

    px(ctx, 3, 3, roofBaseW - 6, ridgeY - 3, PALETTE.rockDark);
    for (let y = 6; y < ridgeY; y += 6) {
      px(ctx, 3, y, roofBaseW - 6, 1, PALETTE.barkOutline);
      for (let x = 6 + ((y / 6) % 2) * 5; x < roofBaseW - 6; x += 10) {
        px(ctx, x, y - 5, 1, 5, PALETTE.rockMid);
      }
    }

    px(ctx, 2, ridgeY, roofBaseW - 4, 5, PALETTE.barkDark);
    px(ctx, 3, ridgeY + 1, roofBaseW - 6, 2, PALETTE.barkLight);

    px(
      ctx,
      3,
      ridgeY + 5,
      roofBaseW - 6,
      roofBaseH - ridgeY - 7,
      PALETTE.rockMid
    );
    for (let y = ridgeY + 11; y < roofBaseH - 2; y += 6) {
      px(ctx, 3, y, roofBaseW - 6, 1, PALETTE.rockDark);
      for (let x = 5 + ((y / 6) % 2) * 5; x < roofBaseW - 6; x += 10) {
        px(ctx, x, y - 5, 1, 5, PALETTE.scarfAccent);
      }
    }

    px(ctx, 2, roofBaseH - 2, roofBaseW - 4, 2, PALETTE.barkOutline);
  });

  // 7. Separate Front Porch Roof / Eaves (368x60)
  const eaveBaseW = 184;
  const eaveBaseH = 30;
  createScaled16Canvas(
    scene,
    'house-porch-eave',
    eaveBaseW,
    eaveBaseH,
    (ctx) => {
      px(ctx, 0, 0, eaveBaseW, eaveBaseH, PALETTE.outlineDark);
      px(ctx, 2, 1, eaveBaseW - 4, eaveBaseH - 4, PALETTE.barkDark);
      px(ctx, 3, 2, eaveBaseW - 6, eaveBaseH - 7, PALETTE.rockMid);

      px(ctx, 3, 8, eaveBaseW - 6, 1, PALETTE.rockDark);
      px(ctx, 3, 16, eaveBaseW - 6, 1, PALETTE.rockDark);
      for (let x = 8; x < eaveBaseW - 8; x += 12) {
        px(ctx, x, 2, 2, eaveBaseH - 7, PALETTE.barkDark);
        px(ctx, x + 5, 9, 1, 6, PALETTE.barkOutline);
      }

      // Subtle central porch gable accent over the doorway column
      px(ctx, 30, 1, 28, 3, PALETTE.barkLight);
      px(ctx, 2, eaveBaseH - 5, eaveBaseW - 4, 3, PALETTE.barkLight);
      px(ctx, 2, eaveBaseH - 2, eaveBaseW - 4, 2, PALETTE.outlineDark);
    }
  );

  // 7b. Chimney in dedicated layer (32x48, origin 0.5, 1)
  createScaled16Canvas(scene, 'house-chimney', 16, 24, (ctx) => {
    // Shadow against roof
    px(ctx, 2, 19, 13, 4, PALETTE.shadowEarth);
    // Rim & dark flue opening
    px(ctx, 3, 2, 10, 5, PALETTE.outlineDark);
    px(ctx, 4, 3, 8, 2, PALETTE.rockLight);
    px(ctx, 5, 4, 6, 2, PALETTE.outlineDark);
    // Brick shaft
    px(ctx, 4, 7, 8, 15, PALETTE.outlineDark);
    px(ctx, 5, 7, 6, 14, PALETTE.scarfAccent);
    px(ctx, 5, 10, 6, 1, PALETTE.barkOutline);
    px(ctx, 5, 14, 6, 1, PALETTE.barkOutline);
    px(ctx, 5, 18, 6, 1, PALETTE.barkOutline);
    px(ctx, 7, 7, 1, 3, PALETTE.barkOutline);
    px(ctx, 9, 11, 1, 3, PALETTE.barkOutline);
    px(ctx, 6, 15, 1, 3, PALETTE.barkOutline);
    px(ctx, 9, 19, 1, 2, PALETTE.barkOutline);
    px(ctx, 4, 21, 8, 1, PALETTE.outlineDark);
  });

  // 8. Interior props (2x scale)
  createScaled16Canvas(scene, 'prop-table', 20, 18, (ctx) => {
    px(ctx, 2, 13, 16, 4, PALETTE.shadowEarth);
    px(ctx, 3, 8, 3, 8, PALETTE.outlineDark);
    px(ctx, 4, 9, 1, 6, PALETTE.barkDark);
    px(ctx, 14, 8, 3, 8, PALETTE.outlineDark);
    px(ctx, 15, 9, 1, 6, PALETTE.barkDark);
    px(ctx, 1, 2, 18, 9, PALETTE.outlineDark);
    px(ctx, 2, 3, 16, 6, PALETTE.barkMid);
    px(ctx, 2, 3, 16, 2, PALETTE.barkLight);
    px(ctx, 2, 8, 16, 2, PALETTE.barkDark);
  });

  createScaled16Canvas(scene, 'prop-crate', 16, 16, (ctx) => {
    px(ctx, 2, 12, 12, 3, PALETTE.shadowEarth);
    px(ctx, 2, 2, 12, 12, PALETTE.outlineDark);
    px(ctx, 3, 3, 10, 10, PALETTE.barkDark);
    px(ctx, 3, 3, 10, 4, PALETTE.barkLight);
    px(ctx, 4, 4, 8, 2, PALETTE.jacketLight);
    px(ctx, 4, 8, 8, 4, PALETTE.barkMid);
    px(ctx, 5, 9, 2, 1, PALETTE.barkDark);
    px(ctx, 7, 10, 2, 1, PALETTE.barkDark);
    px(ctx, 9, 11, 2, 1, PALETTE.barkDark);
  });

  createScaled16Canvas(scene, 'prop-crate-moving', 14, 14, (ctx) => {
    px(ctx, 1, 10, 12, 3, PALETTE.shadowEarth);
    px(ctx, 1, 1, 12, 11, PALETTE.outlineDark);
    px(ctx, 2, 2, 10, 9, PALETTE.barkMid);
    px(ctx, 2, 2, 10, 4, PALETTE.scarfAccent);
    px(ctx, 3, 3, 8, 2, PALETTE.jacketLight);
    px(ctx, 3, 7, 8, 3, PALETTE.barkDark);
    px(ctx, 5, 7, 4, 2, PALETTE.shirtLight);
  });

  createScaled16Canvas(scene, 'prop-storage-crate', 16, 16, (ctx) => {
    px(ctx, 2, 12, 12, 3, PALETTE.shadowEarth);
    px(ctx, 2, 2, 12, 12, PALETTE.outlineDark);
    px(ctx, 3, 3, 10, 10, PALETTE.barkDark);
    px(ctx, 3, 3, 10, 4, PALETTE.jacketDark);
    px(ctx, 4, 4, 8, 2, PALETTE.jacketLight);
    px(ctx, 4, 8, 8, 4, PALETTE.barkMid);
    px(ctx, 7, 6, 2, 3, PALETTE.shirtLight);
  });

  // 9. Drinking water barrel (32x36)
  createScaled16Canvas(scene, 'prop-water-barrel', 16, 18, (ctx) => {
    px(ctx, 2, 14, 12, 3, PALETTE.shadowEarth);
    px(ctx, 3, 2, 10, 14, PALETTE.outlineDark);
    px(ctx, 4, 3, 8, 12, PALETTE.barkMid);
    px(ctx, 4, 3, 8, 3, PALETTE.barkDark);
    px(ctx, 5, 3, 6, 2, PALETTE.waterShallow);
    px(ctx, 6, 3, 3, 1, PALETTE.waterRipple);
    px(ctx, 3, 7, 10, 1, PALETTE.rockDark);
    px(ctx, 3, 12, 10, 1, PALETTE.rockDark);
    px(ctx, 5, 8, 2, 4, PALETTE.barkLight);
  });

  // 10. Cabin bed (32x44)
  createScaled16Canvas(scene, 'prop-bed', 16, 22, (ctx) => {
    px(ctx, 1, 18, 14, 3, PALETTE.shadowEarth);
    px(ctx, 1, 2, 14, 18, PALETTE.outlineDark);
    px(ctx, 2, 3, 12, 3, PALETTE.barkDark);
    px(ctx, 2, 3, 12, 1, PALETTE.barkLight);
    px(ctx, 3, 6, 10, 4, PALETTE.shirtLight);
    px(ctx, 4, 7, 8, 2, PALETTE.sandLight);
    px(ctx, 2, 10, 12, 9, PALETTE.scarfAccent);
    px(ctx, 2, 10, 12, 2, PALETTE.jacketLight);
    px(ctx, 2, 18, 12, 2, PALETTE.barkOutline);
  });
}

function generateItemTextures(scene: Phaser.Scene): void {
  createScaled16Canvas(scene, 'item-branch', 10, 10, (ctx) => {
    px(ctx, 1, 6, 8, 2, PALETTE.outlineDark);
    px(ctx, 2, 6, 6, 1, PALETTE.barkLight);
    px(ctx, 3, 5, 4, 1, PALETTE.barkMid);
    px(ctx, 6, 3, 2, 2, PALETTE.outlineDark);
    px(ctx, 6, 4, 1, 1, PALETTE.barkLight);
  });

  createScaled16Canvas(scene, 'item-small_stone', 10, 10, (ctx) => {
    px(ctx, 2, 4, 6, 5, PALETTE.outlineDark);
    px(ctx, 3, 5, 4, 3, PALETTE.rockMid);
    px(ctx, 3, 5, 3, 1, PALETTE.rockLight);
    px(ctx, 5, 7, 2, 1, PALETTE.rockDark);
  });

  createScaled16Canvas(scene, 'item-coconut', 10, 10, (ctx) => {
    px(ctx, 2, 3, 6, 6, PALETTE.outlineDark);
    px(ctx, 3, 4, 4, 4, PALETTE.barkDark);
    px(ctx, 3, 4, 2, 2, PALETTE.barkLight);
    px(ctx, 4, 5, 1, 1, PALETTE.barkMid);
  });

  createScaled16Canvas(scene, 'item-empty_bottle', 10, 10, (ctx) => {
    px(ctx, 4, 1, 2, 2, PALETTE.outlineDark);
    px(ctx, 3, 3, 4, 6, PALETTE.outlineDark);
    px(ctx, 4, 2, 2, 1, PALETTE.shirtLight);
    px(ctx, 4, 4, 2, 4, PALETTE.waterShallow);
    px(ctx, 4, 4, 1, 3, PALETTE.waterRipple);
  });

  createScaled16Canvas(scene, 'item-water_bottle', 10, 10, (ctx) => {
    px(ctx, 4, 1, 2, 2, PALETTE.outlineDark);
    px(ctx, 3, 3, 4, 6, PALETTE.outlineDark);
    px(ctx, 4, 2, 2, 1, PALETTE.shirtLight);
    px(ctx, 4, 4, 2, 4, PALETTE.waterRipple);
    px(ctx, 4, 6, 2, 2, PALETTE.waterMid);
  });

  createScaled16Canvas(scene, 'item-canned_food', 10, 10, (ctx) => {
    px(ctx, 2, 3, 6, 6, PALETTE.outlineDark);
    px(ctx, 3, 4, 4, 4, PALETTE.rockLight);
    px(ctx, 3, 5, 4, 2, PALETTE.scarfAccent);
    px(ctx, 4, 4, 2, 1, PALETTE.shirtLight);
  });
}

/**
 * Generates proportional 32x32 / 32x48 procedural fallback textures for every key
 * that was not already loaded from an external PNG in `/assets/sprites/manifest.json`.
 */
export function generateProceduralTextures(scene: Phaser.Scene): void {
  generateTerrainTiles(scene);
  generateTreeTextures(scene);
  generateRockTextures(scene);
  generateCharacterTextures(scene);
  generateHouseTextures(scene);
  generateItemTextures(scene);
}
