import cv2

from utils import get_center_of_bbox


class BallDrawer:
    """A ring on the ball and a short fading trail behind it."""

    def __init__(self, trail=12, color=(0, 140, 255)):
        self.trail = trail
        self.color = color

    def draw(self, video_frames, ball_tracks):
        for frame_num, frame in enumerate(video_frames):
            start = max(0, frame_num - self.trail)
            points = [get_center_of_bbox(t["bbox"]) if t.get("bbox") else None for t in ball_tracks[start:frame_num + 1]]
            for i in range(1, len(points)):
                if points[i - 1] and points[i]:
                    cv2.line(frame, points[i - 1], points[i], self.color, max(1, int(3 * i / len(points))), cv2.LINE_AA)
            ball = ball_tracks[frame_num]
            if ball.get("bbox"):
                # A thin ring where the position was filled in, a solid one where the model saw it.
                cv2.circle(frame, get_center_of_bbox(ball["bbox"]), 9, self.color, 1 if ball.get("interpolated") else 2, cv2.LINE_AA)
        return video_frames
