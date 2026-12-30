"""Build and serve the local-only Head Spin dependencies (MediaPipe, Apache 2.0)."""
import hashlib
import io
from pathlib import Path
import tarfile
from urllib.request import urlopen
from starlette.responses import FileResponse, Response
from starlette.routing import Route

BASE = Path(__file__).resolve().parent
DEST = BASE / ".reel-vision"
RUNTIME = "https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-0.10.21.tgz"
MODEL = ("https://storage.googleapis.com/mediapipe-models/image_segmenter/"
         "selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite")
FILES = ["vision_bundle.mjs"] + [
    f"wasm/vision_wasm_{variant}internal.{ext}"
    for variant in ("", "nosimd_") for ext in ("js", "wasm")
]
TYPES = {".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm",
         ".tflite": "application/octet-stream", ".txt": "text/plain"}


def download(url, expected):
    with urlopen(url, timeout=25) as source:
        data = source.read(32 * 1024 * 1024)
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError("Unexpected MediaPipe asset digest")
    return data


def install():
    runtime = download(RUNTIME, "343736570f433c0100ffc360dbe70f09cc502a5fc573f5cd95954692edc9cfde")
    model = download(MODEL, "c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0")
    (DEST / "wasm").mkdir(parents=True, exist_ok=True)
    with tarfile.open(fileobj=io.BytesIO(runtime), mode="r:gz") as package:
        for name in FILES:
            asset = package.getmember("package/" + name)
            if not asset.isfile() or asset.size > 32 * 1024 * 1024:
                raise ValueError("Invalid runtime file")
            (DEST / name).write_bytes(package.extractfile(asset).read())
    (DEST / "selfie.tflite").write_bytes(model)
    license_path = Path("/usr/share/common-licenses/Apache-2.0")
    if license_path.is_file():
        license_text = license_path.read_text(encoding="utf8")
    else:
        with urlopen("https://www.apache.org/licenses/LICENSE-2.0.txt", timeout=12) as src:
            license_text = src.read(25000).decode("utf8")
    if "Apache License" not in license_text or "END OF TERMS AND CONDITIONS" not in license_text:
        raise ValueError("Apache license unavailable")
    (DEST / "NOTICE.txt").write_text(
        "MediaPipe Tasks Vision 0.10.21 and SelfieMulticlass model\n"
        "Copyright The MediaPipe Authors. https://github.com/google-ai-edge/mediapipe\n"
        + license_text, encoding="utf8")


async def serve(request):
    name = request.path_params["name"]
    if name == "head_spin.mjs":
        path = BASE / name
        cache = "no-cache"
    elif name in FILES or name in {"selfie.tflite", "NOTICE.txt"}:
        path = DEST / name
        cache = "public, max-age=31536000, immutable"
    else:
        return Response(status_code=404)
    if not path.is_file() or not (DEST / "NOTICE.txt").is_file():
        return Response(status_code=503)
    return FileResponse(path, media_type=TYPES[path.suffix],
                        headers={"Cache-Control": cache, "X-Content-Type-Options": "nosniff"})


routes = [Route("/ffl-vision/v1/{name:path}", serve, methods=["GET", "HEAD"])]

if __name__ == "__main__":
    install()
