# Basketball analysis with YOLO

Takes a clip of a basketball game and works out who is on which team, who has the ball, and when it changes hands. I started it to learn object detection and tracking properly, on a problem where the boxes are only the first step.

**Open the viewer:** https://basketball-yolo-analysis.vercel.app  
It plays a sample clip with the tracks drawn on top. You can switch layers on and off, click a player to follow them, and jump to any pass or turnover.

![The web viewer](docs/viewer.jpg)

## What it does

1. **Detect.** YOLO11 runs on every frame at 1280 px and returns boxes for people and for the ball. At the default 640 the far-side players in this footage are too small to find.
2. **Track.** ByteTrack links the person boxes across frames, so each player keeps a number.
3. **Keep the court.** The stock model also finds the crowd, the bench and the scorer's table. `analysis/court_filter.py` looks at the strip of pixels under each pair of feet and keeps the box only when it is floor coloured. The floor colour is read from the frame, not hard-coded.
4. **Teams.** `analysis/team_assigner.py` samples the chest colour of every track over time, takes the median and clusters the tracks into two groups with k-means. Tracks far from both groups, usually referees, are left out of the stats.
5. **Ball.** `trackers/ball_tracker.py` keeps every candidate box at first, drops the ones that are too big to be a ball, picks the one that continues the previous position, and fills gaps of up to 20 frames with a straight line.
6. **Possession.** `analysis/possession.py` gives the ball to the nearest player once it has stayed with them for six frames. A new holder on the same team is a pass, on the other team a turnover.
7. **Draw and export.** An annotated video, plus a JSON file of every box that the web viewer draws from.

![One frame of the annotated video](docs/annotated-frame.jpg)

## Results on the sample clip

23 seconds, 690 frames, 1280×720, filmed on a phone from the stands. YOLO11m, stock COCO weights.

| | |
|---|---|
| Players on court per frame | about 10 |
| Frames where a ball candidate was found | 131 of 690 |
| Kept after the size and jump checks | 90 |
| With gaps filled | 324 (46%) |
| Possession, team 1 / team 2 | 53.5% / 46.5% |
| Passes / turnovers picked up | 5 / 2 |

Read those last two rows with care. The ball is about a dozen pixels wide here and hidden most of the time, so possession is only known for under half the clip. The numbers describe what the pipeline saw, not what a scorer would write down.

The first version of the ball logic simply took the most confident detection per frame. On this clip that was a round sponsor board at the side of the court more often than the ball, and "possession" came out at 84% for one team. The size check and the continuity check in step 5 exist because of that.

## Run it

```bash
git clone https://github.com/titan007-A/Basketball_YOLO_analysis.git
cd Basketball_YOLO_analysis
pip install -r requirements.txt

python main.py --video input_video/video_1.mp4 --json web/data/tracks.json
```

The weights download themselves on the first run. An NVIDIA GPU is strongly recommended: the 23-second sample takes a couple of minutes on an RTX 5050 laptop card.

| Option | Default | |
|---|---|---|
| `--video` | `input_video/video_1.mp4` | the clip to analyse |
| `--model` | `yolo11m.pt` | any YOLO weights. Custom ones with `Player` and `Ball` classes work too |
| `--ball-model` | same as `--model` | separate weights for the ball |
| `--output` | `output_videos/output_video.mp4` | annotated video |
| `--json` | off | also write the tracks for the web viewer |
| `--fresh` | off | ignore cached detections in `stubs/` |

Detections are cached in `stubs/`, so changing the drawing or the possession rules does not mean waiting for the model again.

```bash
pytest          # 8 tests for the logic that does not need a model
```

To see the viewer locally, put the clip at `web/sample.mp4` and serve the `web` folder: `python -m http.server --directory web`.

## Layout

```
main.py                 the pipeline, start to finish
trackers/               player tracking, ball candidates and clean-up
analysis/               court filter, team assignment, possession, JSON export
drawer/                 rings, ball trail, possession bar
utils/                  video reading, box helpers, caching
web/                    the viewer (plain HTML, CSS and one JS file)
tests/
```

## What is wrong with it

- **Track numbers are not stable.** When two players cross, ByteTrack often loses one and hands out a new number, so one person can show up as several rows. Re-identification by appearance would fix a lot of this.
- **Dark clothes are dark clothes.** A coach in black standing on the sideline looks like a player of the dark team to a colour-only rule.
- **No real-world units.** Everything is in pixels of a panning camera. Mapping the court lines to a top-down view is what would make speed, distance and a shot chart possible, and it is the next thing I want to build.
- **The whole clip is read into memory**, which is fine for 30 seconds and not for a full game.

## Credits

Sample clip: a Canberra Capitals game from 13 November 2011, filmed by LauraHale, from [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:13_November_2011_Canberra_Capitals_game_2204.theora.ogv), licensed CC BY-SA 3.0. I re-encoded it to MP4.

Detection and tracking use [Ultralytics YOLO11](https://github.com/ultralytics/ultralytics), which is AGPL-3.0.
