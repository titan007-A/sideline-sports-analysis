# Sideline: sports video analysis

Tracks the players in a match video, splits them into two teams by shirt colour, follows the ball when it can be seen, and builds heatmaps and movement numbers. It started as a basketball-only project; the browser version now works on any sport where people run around a field or court.

**Open it: https://sideline-sports-pi.vercel.app**

![Sideline analysing a basketball clip](docs/sideline.jpg)

There are two parts in this repo:

| | Where | What it is for |
|---|---|---|
| Browser app | `web/` | Any sport, any clip, camera or live screen share. Runs on the viewer's device. |
| Python pipeline | `main.py` and the folders next to it | Basketball, offline, with a larger model and possession and pass detection. |

## The browser app

Pick a sport, then a source:

- **Sample clip**: a short basketball clip to see what the tool does.
- **Upload a clip**: any video file your browser can play. It is read locally and never uploaded.
- **Camera**: a phone or webcam pointed at a game.
- **Live: share a tab or screen**: open a live stream in another tab, share that tab, and it is analysed as it plays.

What you get, updating as the video plays:

- players in view now, on average, and at most
- two teams from shirt colour, with how many of each are in view and which side of the picture each spends its time on
- the ball with a short trail, and the share of frames in which it was seen at all
- a heatmap of where players stood, for everyone or per team, also as a layer on the video
- a ranking of who covered the most ground
- players in view over time
- the numbers as JSON, or the current frame as a PNG

### How it works

`web/detect.js` runs YOLO11n (COCO weights, exported to ONNX) through onnxruntime-web, on WebGPU if the browser has it and WebAssembly if not. It keeps four classes: person, sports ball, baseball bat and tennis racket.

`web/track.js` has no browser code in it. It links detections between frames by overlap, falling back to distance when a player moved too far to overlap, splits teams with a two-way k-means on the average chest colour, and adds up the statistics. Because it is plain JavaScript it is tested with `node --test`.

`web/app.js` is the page: sources, the loop, drawing and the side panel. One frame is analysed at a time while the video keeps playing, so a slow device analyses fewer frames instead of falling behind.

### What it cannot do

I would rather list these than have the numbers look more certain than they are.

- **It does not know any sport's rules.** No goals, points, fouls or offsides.
- **Small, fast balls are missed.** On the sample clip the ball is found in roughly one frame in ten. A cricket ball, shuttle or hockey puck is not found at all. The "ball seen" percentage is on screen so you can judge everything else about the ball by it.
- **Referees and people on the sideline count as players**, and each is put with whichever team colour is closer.
- **Distances are estimates.** They assume a 1.75 m player and a camera that does not move. With a panning broadcast camera they are useful as a ranking only.
- **Positions are positions in the picture**, not on the pitch. There is no camera calibration.
- **Speed depends on the device.** Without a GPU, in headless Chromium, one frame took about 230 ms, so about four frames a second were analysed. I have not measured WebGPU.
- A direct link to a stream cannot be opened, because browsers do not let a page read video from another site. Sharing the tab is the way round that.

### Run it

```
cd web
python3 -m http.server 8000
```

```
node --test tests/*.test.mjs
```

## The Python pipeline (basketball)

This is the original project. It is slower and offline, and in exchange it uses a bigger model at a higher resolution and goes further on one sport.

### What it does

1. **Detect.** YOLO11 runs on every frame at 1280 px and returns boxes for people and for the ball. At the default 640 the far-side players in this footage are too small to find.
2. **Track.** ByteTrack links the person boxes across frames, so each player keeps a number.
3. **Keep the court.** The stock model also finds the crowd, the bench and the scorer's table. `analysis/court_filter.py` looks at the strip of pixels under each pair of feet and keeps the box only when it is floor coloured. The floor colour is read from the frame, not hard-coded.
4. **Teams.** `analysis/team_assigner.py` samples the chest colour of every track over time, takes the median and clusters the tracks into two groups with k-means. Tracks far from both groups, usually referees, are left out of the stats.
5. **Ball.** `trackers/ball_tracker.py` keeps every candidate box at first, drops the ones that are too big to be a ball, picks the one that continues the previous position, and fills gaps of up to 20 frames with a straight line.
6. **Possession.** `analysis/possession.py` gives the ball to the nearest player once it has stayed with them for six frames. A new holder on the same team is a pass, on the other team a turnover.
7. **Draw and export.** An annotated video, plus a JSON file of every box.

![One frame of the annotated video](docs/annotated-frame.jpg)

### Results on the sample clip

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

### Run it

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
| `--json` | off | also write every track to a JSON file |
| `--fresh` | off | ignore cached detections in `stubs/` |

Detections are cached in `stubs/`, so changing the drawing or the possession rules does not mean waiting for the model again.

```bash
pytest          # 8 tests for the logic that does not need a model
```


### Layout

```
main.py                 the pipeline, start to finish
trackers/               player tracking, ball candidates and clean-up
analysis/               court filter, team assignment, possession, JSON export
drawer/                 rings, ball trail, possession bar
utils/                  video reading, box helpers, caching
web/                    the browser app (see above)
tests/
```

### What is wrong with it

- **Track numbers are not stable.** When two players cross, ByteTrack often loses one and hands out a new number, so one person can show up as several rows. Re-identification by appearance would fix a lot of this.
- **Dark clothes are dark clothes.** A coach in black standing on the sideline looks like a player of the dark team to a colour-only rule.
- **No real-world units.** Everything is in pixels of a panning camera. Mapping the court lines to a top-down view is what would make speed, distance and a shot chart possible, and it is the next thing I want to build.
- **The whole clip is read into memory**, which is fine for 30 seconds and not for a full game.

### Credits

Sample clip: a Canberra Capitals game from 13 November 2011, filmed by LauraHale, from [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:13_November_2011_Canberra_Capitals_game_2204.theora.ogv), licensed CC BY-SA 3.0. I re-encoded it to MP4.

Detection and tracking use [Ultralytics YOLO11](https://github.com/ultralytics/ultralytics), which is AGPL-3.0.
