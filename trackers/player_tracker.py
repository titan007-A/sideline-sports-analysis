from ultralytics import YOLO
import supervision as sv 
import sys 
sys.path.append('../')
from utils import read_stub, save_stub


class Player_tracker:
    def __init__(self,model_path):
        self.tracker = sv.ByteTrack()
        self.model = YOLO(model_path)

    def detect_frames(self,frames):
        batch_size = 20
        detections = []
        for i in range(0,len(frames),batch_size):
            detections_batch = self.model.predict(frames[i:i+batch_size],conf=0.5)
            detections += detections_batch
        return detections

    def get_object_tracks(self, frames, read_from_stub=False, stub_path=None):

            tracks = read_stub(read_from_stub,stub_path)
            if tracks is not None:
                if len(tracks) == len(frames):
                    return tracks
        
            # 1. Get detections for all frames
            detections = self.detect_frames(frames)
            
            # 2. Initialize the tracks list (one empty dict per frame)
            tracks = [{} for _ in range(len(frames))]

            for frame_num, detection in enumerate(detections):
                # Get class names and create an inverse mapping (name -> id)
                cls_names = detection.names
                class_names_inv = {v: k for k, v in cls_names.items()}
                
                # Convert YOLO results to Supervision format
                detection_supervision = sv.Detections.from_ultralytics(detection)

                # Update tracker with current frame detections
                detection_with_tracks = self.tracker.update_with_detections(detection_supervision)

                    # Iterate using the length of the detections found in this frame
                for i in range(len(detection_with_tracks)):
                    # Pull data using the index 'i' from the internal arrays
                    bbox = detection_with_tracks.xyxy[i].tolist()
                    cls_id = detection_with_tracks.class_id[i]
                    track_id = detection_with_tracks.tracker_id[i]

                    # Filter for the "Player" class
                    if cls_id == class_names_inv.get("Player"):
                        tracks[frame_num][track_id] = {"bbox": bbox}
            save_stub(stub_path,tracks)

            return tracks