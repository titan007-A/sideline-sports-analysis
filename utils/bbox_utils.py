def get_center_of_bbox(bbox):
    x1, y1, x2, y2 = bbox
    return int((x1 + x2) / 2), int((y1 + y2) / 2)


def get_bbox_width(bbox):
    return bbox[2] - bbox[0]


def get_bbox_height(bbox):
    return bbox[3] - bbox[1]


def get_foot_position(bbox):
    """Middle of the bottom edge: where the player touches the floor."""
    x1, _, x2, y2 = bbox
    return int((x1 + x2) / 2), int(y2)


def distance_to_bbox(point, bbox):
    """0 when the point is inside the box, otherwise the gap to its nearest edge."""
    px, py = point
    x1, y1, x2, y2 = bbox
    dx = max(x1 - px, 0, px - x2)
    dy = max(y1 - py, 0, py - y2)
    return (dx * dx + dy * dy) ** 0.5
