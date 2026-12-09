import os

import cv2


def read_video(video_path):
    """Returns (frames, fps). Everything is held in memory, so keep clips short."""
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        raise FileNotFoundError(f"Could not open {video_path}")
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    frames = []
    while True:
        ret, frame = cap.read()
        if not ret:
            break
        frames.append(frame)
    cap.release()
    return frames, fps


def save_video(output_video_frames, output_video_path, fps=30.0):
    folder = os.path.dirname(output_video_path)
    if folder:
        os.makedirs(folder, exist_ok=True)
    height, width = output_video_frames[0].shape[:2]
    fourcc = cv2.VideoWriter_fourcc(*("mp4v" if output_video_path.endswith(".mp4") else "XVID"))
    out = cv2.VideoWriter(output_video_path, fourcc, fps, (width, height))
    for frame in output_video_frames:
        out.write(frame)
    out.release()
