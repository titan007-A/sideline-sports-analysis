"""Tests for the parts that do not need a model: ball clean-up, possession, the court filter."""
import numpy as np

from analysis import CourtFilter, PossessionDetector, TeamAssigner
from trackers.ball_tracker import Ball_tracker
from utils import distance_to_bbox, get_center_of_bbox, get_foot_position


def ball_tracker():
    return Ball_tracker.__new__(Ball_tracker)  # skip loading weights


def box(x, y, size=10):
    return {"bbox": [x, y, x + size, y + size]}


def test_bbox_helpers():
    assert get_center_of_bbox([10, 20, 30, 60]) == (20, 40)
    assert get_foot_position([10, 20, 30, 60]) == (20, 60)
    assert distance_to_bbox((20, 40), [10, 20, 30, 60]) == 0
    assert distance_to_bbox((40, 40), [10, 20, 30, 60]) == 10


def test_ball_gap_is_filled_with_a_straight_line():
    tracks = [box(0, 0), {}, {}, {}, box(40, 80)]
    filled = ball_tracker().interpolate(tracks)
    assert [round(t["bbox"][0]) for t in filled] == [0, 10, 20, 30, 40]
    assert [t["interpolated"] for t in filled] == [False, True, True, True, False]


def test_long_gaps_and_the_ends_are_left_empty():
    tracks = [{}, box(0, 0)] + [{}] * 30 + [box(10, 10), {}]
    filled = ball_tracker().interpolate(tracks, max_gap=20)
    assert filled[0] == {} and filled[-1] == {}
    assert filled[25] == {}


def test_the_ball_is_picked_by_size_and_by_where_it_was():
    player = [{1: {"bbox": [0, 0, 50, 150]}}] * 4
    ball = lambda x, y, s=14, conf=0.3: {"bbox": [x, y, x + s, y + s], "conf": conf}
    candidates = [
        [ball(100, 100), ball(500, 80, s=60, conf=0.9)],   # the big one is a sponsor board
        [ball(106, 100)],
        [ball(900, 500, conf=0.8)],                        # right size, but it cannot have got there
        [ball(118, 102), ball(700, 300, conf=0.9)],
    ]
    picked = ball_tracker().pick(candidates, player)
    assert [round(p["bbox"][0]) if p else None for p in picked] == [100, 106, None, 118]


def test_possession_needs_a_few_frames_before_it_switches():
    a, b = {"bbox": [0, 0, 40, 100]}, {"bbox": [300, 0, 340, 100]}
    players = [{1: a, 2: b}] * 20
    ball = [box(15, 40)] * 8 + [box(315, 40)] * 3 + [box(15, 40)] * 9
    holders = PossessionDetector(hold_frames=6).detect(players, ball)
    assert holders[4] is None       # not long enough yet
    assert holders[7] == 1
    assert set(holders[8:]) == {1}  # three frames near player 2 is a flicker, not a pass


def test_pass_and_turnover_are_told_apart():
    holders = [1] * 5 + [None] * 3 + [2] * 5 + [3] * 5
    teams = {1: 1, 2: 1, 3: 2}
    events = PossessionDetector.events(holders, teams, fps=10)
    assert [(e["type"], e["from"], e["to"]) for e in events] == [("pass", 1, 2), ("turnover", 2, 3)]
    assert PossessionDetector.share(holders, teams) == {1: 66.7, 2: 33.3}


def test_only_people_standing_on_the_floor_are_kept():
    import cv2
    frame = np.zeros((200, 300, 3), np.uint8)
    frame[:100] = cv2.cvtColor(np.uint8([[[110, 200, 150]]]), cv2.COLOR_HSV2BGR)[0][0]   # blue stands
    frame[100:] = cv2.cvtColor(np.uint8([[[15, 180, 200]]]), cv2.COLOR_HSV2BGR)[0][0]    # wooden floor
    players = [{1: {"bbox": [50, 110, 80, 170]}, 2: {"bbox": [200, 20, 230, 80]}}]
    kept = CourtFilter().keep([frame], players)
    assert list(kept[0]) == [1]


def test_teams_split_by_shirt_and_the_grey_referee_is_left_out():
    frame = np.full((300, 600, 3), 90, np.uint8)
    spots = {1: (20, 250), 2: (120, 245), 3: (220, 20), 4: (320, 25), 5: (420, 128)}
    for x, shade in spots.values():
        frame[50:250, x:x + 60] = shade
    players = [{t: {"bbox": [x, 50, x + 60, 250]} for t, (x, _) in spots.items()}] * 10
    teams = TeamAssigner().assign([frame] * 10, players)
    assert teams[1] == teams[2] == 1    # light shirts are always team 1
    assert teams[3] == teams[4] == 2
    assert teams[5] == 0
