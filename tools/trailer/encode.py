"""Joins the finished pictures and the mix into a video with Blender's own encoder.
    blender --background --factory-startup --python tools/trailer/encode.py -- <pictures folder> <mix.wav> <out.mp4> [kilobits a second]"""
import sys
from pathlib import Path
import bpy

pictures, sound, out, *rest = sys.argv[sys.argv.index('--') + 1:]
files = sorted(p.name for p in Path(pictures).glob('*.jpg'))
s = bpy.context.scene
strips = s.sequence_editor_create().strips
strip = strips.new_image('cut', str(Path(pictures) / files[0]), 1, 1)
for f in files[1:]: strip.elements.append(f)
strip.frame_final_duration = len(files)
strips.new_sound('mix', sound, 2, 1)
s.frame_start, s.frame_end = 1, len(files)
r = s.render
r.resolution_x, r.resolution_y, r.resolution_percentage, r.fps = 1920, 1080, 100, 60
s.view_settings.view_transform = 'Standard'
if hasattr(r.image_settings, 'media_type'): r.image_settings.media_type = 'VIDEO'
r.image_settings.file_format = 'FFMPEG'
f = r.ffmpeg
f.format, f.codec, f.ffmpeg_preset, f.gopsize = 'MPEG4', 'H264', 'BEST' if rest and int(rest[0]) < 8000 else 'GOOD', 120
f.constant_rate_factor = 'NONE'
f.video_bitrate = int(rest[0]) if rest else 12000
f.maxrate, f.minrate, f.buffersize = f.video_bitrate * 2, 0, f.video_bitrate * 2
f.audio_codec, f.audio_bitrate, f.audio_mixrate, f.audio_channels = 'AAC', 256, 48000, 'STEREO'
r.use_file_extension = False
r.filepath = out
bpy.ops.render.render(animation=True)
