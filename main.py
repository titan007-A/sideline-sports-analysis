import argparse

from analysis import CourtFilter, PossessionDetector, TeamAssigner
from analysis.export import export_json
from drawer import BallDrawer, PlayerTracksDrawer, StatsDrawer
from trackers import Ball_tracker, Player_tracker
from utils import read_video, save_video


def parse_args():
    p = argparse.ArgumentParser(description="Track players and the ball in a basketball clip.")
    p.add_argument("--video", default="input_video/video_1.mp4")
    p.add_argument("--model", default="yolo11m.pt", help="YOLO weights. Stock COCO weights work; so do custom ones with Player / Ball classes.")
    p.add_argument("--ball-model", default=None, help="Separate weights for the ball, if you trained some.")
    p.add_argument("--output", default="output_videos/output_video.mp4")
    p.add_argument("--json", default=None, help="Also write the tracks as JSON (used by the web viewer).")
    p.add_argument("--stubs", default="stubs", help="Folder for cached detections.")
    p.add_argument("--fresh", action="store_true", help="Ignore cached detections and run the model again.")
    return p.parse_args()


def main():
    args = parse_args()
    frames, fps = read_video(args.video)
    print(f"{len(frames)} frames at {fps:.0f} fps")

    # 1. detect and track
    player_tracks = Player_tracker(args.model).get_object_tracks(
        frames, read_from_stub=not args.fresh, stub_path=f"{args.stubs}/player_track_stubs.pkl")
    ball_tracker = Ball_tracker(args.ball_model or args.model)
    ball_candidates = ball_tracker.get_object_tracks(
        frames, read_from_stub=not args.fresh, stub_path=f"{args.stubs}/ball_track_stubs.pkl")

    # 2. clean up
    player_tracks = CourtFilter().keep(frames, player_tracks)
    seen = sum(1 for b in ball_candidates if b)
    ball_tracks = ball_tracker.interpolate(ball_tracker.pick(ball_candidates, player_tracks))
    kept = sum(1 for b in ball_tracks if b.get("bbox") and not b.get("interpolated"))
    filled = sum(1 for b in ball_tracks if b.get("bbox"))
    print(f"ball: candidates in {seen} frames, {kept} kept, {filled} after filling gaps ({100 * filled // len(frames)}%)")

    # 3. teams and possession
    assigner = TeamAssigner()
    teams = assigner.assign(frames, player_tracks)
    possession = PossessionDetector()
    holders = possession.detect(player_tracks, ball_tracks)
    events = possession.events(holders, teams, fps)
    share = possession.share(holders, teams)
    print(f"possession {share}, {sum(e['type'] == 'pass' for e in events)} passes, "
          f"{sum(e['type'] == 'turnover' for e in events)} turnovers")

    # 4. draw
    out = PlayerTracksDrawer(assigner.team_colors).draw(frames, player_tracks, teams, holders)
    out = BallDrawer().draw(out, ball_tracks)
    out = StatsDrawer(assigner.team_colors).draw(out, holders, teams, events)
    save_video(out, args.output, fps)
    print(f"wrote {args.output}")

    if args.json:
        h, w = frames[0].shape[:2]
        export_json(args.json, fps=fps, size=(w, h), player_tracks=player_tracks, ball_tracks=ball_tracks,
                    teams=teams, team_colors=assigner.team_colors, holders=holders, events=events, share=share)
        print(f"wrote {args.json}")


if __name__ == "__main__":
    main()
