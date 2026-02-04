import os

from utils import read_video, save_video,stubs_utils
from trackers import Player_tracker
from drawer import ( PlayerTracksDrawer)
def main():

    #read video
    video_frames = read_video("input_video/video_1.mp4")
  
    #initialise tracker
    player_tracker = Player_tracker("model/player.pt")


    #run trackers 
    
    player_tracks = player_tracker.get_object_tracks(video_frames,
                                       read_from_stub=True,
                                       stub_path= 'stubs/player_track_stubs.pkl'
                                      )

  
    #draw output
    #initialise drawers

    player_tracks_drawer = PlayerTracksDrawer()

    #DRAW Objest Tracks

    output_video_frames = player_tracks_drawer.draw(video_frames,player_tracks)

    #save video
    save_video(output_video_frames,"output_videos/output_video.avi")



if __name__ == "__main__":
    main()
