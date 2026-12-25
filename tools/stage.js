// Helpers for scripts run by shoot.mjs. Time only moves when a script asks, so pictures can be repeated.
function stage(game) {
  const { view } = game, canvas = view.renderer.domElement, D = Math.PI / 180;
  view.rendering = view.render.bind(view);
  view.render = () => {}; // The page's own loop no longer draws.
  const draw = (dt = 0, laser = false) => view.rendering(dt, laser);
  const snap = async (name, q = 0.92) => {
    draw(0);
    window.savePicture(JSON.stringify({ name: `${name}.jpg`, data: canvas.toDataURL('image/jpeg', q) }));
  };
  return {
    D, draw, snap,
    /** Puts the player somewhere and settles the camera. */
    at(x, z, facing = 90) {
      const p = game.world.player;
      p.health = 1e6; view.pain = 0; p.x = x; p.z = z; p.heading = facing * D; p.vx = p.vz = 0; p.invulnerable = 1e9;
      view.focus.set(x + Math.sin(p.heading) * 2.4, view.base(x, z), z + Math.cos(p.heading) * 2.4); view.shade = view.indoors();
      draw(0.016);
    },
    clear() { game.world.zombies = []; },
    zombie(kind, x, z, state = 'chase', facing = -90) { const q = game.world.addZombie(kind, x, z, state); q.heading = facing * D; return q; },
    /** Moves the world on, as the game would, at 60 steps a second. */
    play(seconds, input = {}, each) {
      const none = { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, fire: false, aimAssist: false, reload: false, cycleWeapon: 0, selectWeapon: null };
      for (let t = 0; t < seconds; t += 1 / 60) { game.world.step({ ...none, ...input }, 1 / 60); view.handle(game.world.drainEvents()); draw(1 / 60); each?.(t); }
    },
    /** A picture from any angle: yaw and pitch in degrees, looking at a point. */
    async from(name, x, y, z, yaw, pitch, distance, fov = 34) {
      const cam = view.camera, keep = view.updateCamera, f = cam.fov;
      view.updateCamera = () => {
        cam.fov = fov; cam.updateProjectionMatrix();
        cam.position.set(x + Math.sin(yaw * D) * Math.cos(pitch * D) * distance, y + Math.sin(pitch * D) * distance, z + Math.cos(yaw * D) * Math.cos(pitch * D) * distance);
        cam.lookAt(x, y, z);
      };
      await snap(name);
      view.updateCamera = keep; cam.fov = f; cam.updateProjectionMatrix();
    },
    /** Average milliseconds of graphics card time for one frame, read by waiting for the card. */
    cost(frames = 60) {
      const gl = view.renderer.getContext(), px = new Uint8Array(4), wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      for (let i = 0; i < 10; i++) draw(1 / 60);
      wait();
      const t = performance.now();
      for (let i = 0; i < frames; i++) { draw(1 / 60); wait(); }
      return +((performance.now() - t) / frames).toFixed(2);
    },
  };
}
