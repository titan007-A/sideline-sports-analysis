import cv2
import numpy as np

from utils import get_bbox_width, get_center_of_bbox


def draw_ellipse(frame, bbox, color, track_id=None, thickness=2):
    y2 = int(bbox[3])
    x_center, _ = get_center_of_bbox(bbox)
    width = get_bbox_width(bbox)

    axes = (int(width * 0.6), int(width * 0.2))
    # a contrasting line underneath: dark under a light ring, light under a dark one
    under = (0, 0, 0) if sum(color) > 380 else (255, 255, 255)
    cv2.ellipse(frame, (x_center, y2), axes, 0, -45, 235, under, thickness + 2, cv2.LINE_AA)
    cv2.ellipse(frame, (x_center, y2), axes, 0, -45, 235, color, thickness, cv2.LINE_AA)

    if track_id is not None:
        label = str(track_id)
        (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.45, 1)
        x1 = x_center - tw // 2 - 5
        y1 = y2 + 6
        cv2.rectangle(frame, (x1, y1), (x1 + tw + 10, y1 + th + 8), color, cv2.FILLED)
        # Dark text on a light tag and the other way round.
        text = (0, 0, 0) if sum(color) > 380 else (255, 255, 255)
        cv2.putText(frame, label, (x1 + 5, y1 + th + 4), cv2.FONT_HERSHEY_SIMPLEX, 0.45, text, 1, cv2.LINE_AA)
    return frame


def draw_triangle(frame, bbox, color):
    x, _ = get_center_of_bbox(bbox)
    y = int(bbox[1]) - 4
    points = np.array([[x, y], [x - 8, y - 14], [x + 8, y - 14]])
    cv2.drawContours(frame, [points], 0, color, cv2.FILLED)
    cv2.drawContours(frame, [points], 0, (0, 0, 0), 1, cv2.LINE_AA)
    return frame
