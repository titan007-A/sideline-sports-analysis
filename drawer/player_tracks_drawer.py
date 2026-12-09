from .utils import draw_ellipse, draw_triangle

REFEREE = (170, 170, 170)
HOLDER = (0, 215, 255)


class PlayerTracksDrawer:
    def __init__(self, team_colors=None):
        self.team_colors = team_colors or {1: (245, 245, 245), 2: (40, 40, 40)}

    def draw(self, video_frames, tracks, teams=None, holders=None):
        teams = teams or {}
        output_video_frames = []
        for frame_num, frame in enumerate(video_frames):
            frame = frame.copy()
            holder = holders[frame_num] if holders else None
            for track_id, player in tracks[frame_num].items():
                team = teams.get(track_id, 0)
                color = tuple(self.team_colors.get(team, REFEREE))
                frame = draw_ellipse(frame, player["bbox"], color, track_id if team else None)
                if track_id == holder:
                    frame = draw_triangle(frame, player["bbox"], HOLDER)
            output_video_frames.append(frame)
        return output_video_frames
