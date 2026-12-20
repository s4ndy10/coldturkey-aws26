"""Build a Linux/Python 3.12 Lambda ZIP directory without copying .env."""

from pathlib import Path
import shutil
import subprocess

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
DEST = HERE / ".package"


def build():
    if DEST.exists():
        shutil.rmtree(DEST)
    DEST.mkdir()
    subprocess.run([
        "uv", "pip", "install",
        "--python-version", "3.12",
        "--python-platform", "x86_64-manylinux2014",
        "--only-binary", ":all:",
        "--target", str(DEST),
        "-r", str(ROOT / "backend" / "requirements.txt"),
        "uvicorn==0.58.0",
        "mangum==0.22.0",
        "boto3==1.45.5",
    ], check=True)
    shutil.copy2(ROOT / "backend" / "app.py", DEST / "backend_app.py")
    shutil.copy2(HERE / "handler.py", DEST / "handler.py")
    shutil.copy2(HERE / "http_handler.py", DEST / "http_handler.py")
    shutil.copy2(HERE / "connection_monitor.py", DEST / "connection_monitor.py")
    print(f"Lambda package ready: {DEST}")


if __name__ == "__main__":
    build()
