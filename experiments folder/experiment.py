from ultralytics import YOLO

model = YOLO("yolo11n.pt")

# results=model.predict("./input_video/video_1.mp4",save= True)

# print(results)

result2 = model.predict("./input_video/video_2.mp4",save = True)

print(result2)