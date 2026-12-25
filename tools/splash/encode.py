"""Joins the rendered pictures of all shots into the film the game plays. With a mix.wav it makes a video with sound and title instead, to show people.
    blender --background --factory-startup --python tools/splash/encode.py -- <out.mp4> [mix.wav] [pictures folder] [kilobits a second] [height]
Without a height the film is as large as its first picture. Smaller shots are enlarged."""
import os, sys
import bpy

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
out, sound, folder, rate, tall, *_ = [*sys.argv[sys.argv.index('--') + 1:], *[''] * 5]
folder = os.path.abspath(folder or os.path.join(ROOT, 'art', 'renders', 'splash', 'frames'))
files = [os.path.join(folder, d, f) for d in ('wall', 'face', 'dog', 'grab', 'blast', 'stand', 'swarm') for f in sorted(os.listdir(os.path.join(folder, d)))]
s = bpy.context.scene; strips = s.sequence_editor_create().strips
# One strip for each shot, because a strip reads from one folder.
at, (w, h) = 1, bpy.data.images.load(files[0]).size[:]
if tall: w, h = int(tall) * 16 // 9, int(tall)
r = s.render; r.resolution_x, r.resolution_y, r.resolution_percentage, r.fps = w, h, 100, 30
for d in dict.fromkeys(os.path.dirname(f) for f in files):
    own = [os.path.basename(f) for f in files if os.path.dirname(f) == d]
    strip = strips.new_image(os.path.basename(d), os.path.join(d, own[0]), 1, at, fit_method='FIT')
    for f in own[1:]: strip.elements.append(f)
    strip.frame_final_duration = len(own); at += len(own)
s.frame_start, s.frame_end = 1, at - 1
# The last shot goes dark.
for f, k in ((at - 46, 1), (at - 1, 0)): strip.blend_alpha = k; strip.keyframe_insert('blend_alpha', frame=f)
strip.blend_type = 'ALPHA_OVER'
if sound:
    strips.new_sound('mix', sound, 3, 1); s.frame_end = 345
    # The title as src/view/splash.ts shows it: out of the dark, and then away.
    path = os.path.join(ROOT, 'src', 'assets', 'title.webp'); im = bpy.data.images.load(path); k0 = min(.78 * w / im.size[0], .66 * h / im.size[1])
    t = strips.new_image('title', path, 4, 266, fit_method='ORIGINAL'); t.frame_final_duration = 80; t.blend_type = 'ALPHA_OVER'
    for f, k in ((266, 1.), (345, 1.065)): t.transform.scale_x = t.transform.scale_y = k * k0; t.transform.keyframe_insert('scale_x', frame=f); t.transform.keyframe_insert('scale_y', frame=f)
    for f, k in ((266, 0), (290, 1), (324, 1), (345, 0)): t.blend_alpha = k; t.keyframe_insert('blend_alpha', frame=f)
s.view_settings.view_transform, s.view_settings.look, s.view_settings.exposure = 'Standard', 'None', 0
if hasattr(r.image_settings, 'media_type'): r.image_settings.media_type = 'VIDEO'
r.image_settings.file_format = 'FFMPEG'
f = r.ffmpeg; f.format, f.codec, f.ffmpeg_preset, f.gopsize, f.constant_rate_factor = 'MPEG4', 'H264', 'BEST', 30, 'NONE'
f.video_bitrate = int(rate or 9000); f.maxrate, f.minrate, f.buffersize = f.video_bitrate * 2, 0, f.video_bitrate * 2
f.audio_codec, f.audio_bitrate = ('AAC', 192) if sound else ('NONE', 192)
r.use_file_extension = False; r.filepath = os.path.abspath(out)
bpy.ops.render.render(animation=True)
