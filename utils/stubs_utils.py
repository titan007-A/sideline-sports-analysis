"""
Saving and loading intermediate results.

Detection is the slow part of the pipeline. While working on the drawing or
the possession logic there is no reason to run the model again on the same
clip, so the tracks are pickled once and read back on the next run.
"""

import os
import pickle


def save_stub(stub_path, obj):
    if stub_path is None:
        return
    folder = os.path.dirname(stub_path)
    if folder:
        os.makedirs(folder, exist_ok=True)
    with open(stub_path, "wb") as f:
        pickle.dump(obj, f)


def read_stub(read_from_stub, stub_path):
    if read_from_stub and stub_path is not None and os.path.exists(stub_path):
        with open(stub_path, "rb") as f:
            return pickle.load(f)
    return None
