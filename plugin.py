# /// script
# requires-python = ">=3.12"
#
# [tool.orcaslicer.plugin]
# name = "Qrca"
# description = "Design QR code plaques and signs, and add them to the plate as separate, colorable parts."
# author = "Qrca"
# version = "__VERSION__"
# ///
"""Qrca, a QR code studio for OrcaSlicer.

The studio is a web page, packed at the end of this file. It draws the plaque, checks that it scans and
builds a 3MF whose parts (base, QR dots, corner frames, corner centers, frame, logo) are separate bodies.

OrcaSlicer 2.5 has no plugin call that adds a model. So the 3MF is offered for one download on this
computer only, and OrcaSlicer is asked to open that link, which is the way it opens models from web sites.

Copyright (C) 2026 bmelton. Qrca is free software under the GNU Affero General Public License, version 3,
without any warranty. The source and the full license are at https://github.com/bmelton/qrca

The page bundles open source libraries and a font. Their licenses are at the end of this file.
"""
import base64
import ctypes
import gzip
import json
import os
import subprocess
import sys
import threading
import traceback
import uuid
from http.server import BaseHTTPRequestHandler
from socketserver import TCPServer

import orca

VERSION = "__VERSION__"
PORT = 53878  # fixed, like the file name: the permission has to name the exact command
MODEL_NAME = "qrca-plaque.3mf"
LINK = f"orcaslicer://open?file=http://127.0.0.1:{PORT}/{MODEL_NAME}"
MARK = "__MARK__"
WINDOWS = sys.platform == "win32"


def downloads():
    """The Downloads folder. Windows lets people move it, so ask there."""
    if WINDOWS:
        folder = ctypes.c_wchar_p()
        downloads_id = (ctypes.c_byte * 16).from_buffer_copy(uuid.UUID("374DE290-123F-4565-9164-39C4925E467B").bytes_le)
        found = ctypes.WinDLL("shell32").SHGetKnownFolderPath(ctypes.byref(downloads_id), 0, None, ctypes.byref(folder))
        path = folder.value
        ctypes.WinDLL("ole32").CoTaskMemFree(folder)
        if found == 0 and path:
            return path
    return os.path.join(os.path.expanduser("~"), "Downloads")


DOWNLOADS = downloads()


# ---- hand-off to the OrcaSlicer that is running this plugin ----

def open_command():
    """The command that passes the link on. It names this app, so another installed slicer never answers instead."""
    if WINDOWS:
        return None  # there the link goes straight to the window, see tell_window
    if sys.platform == "darwin":
        size = ctypes.c_uint32(4096)
        buffer = ctypes.create_string_buffer(size.value)
        if ctypes.CDLL(None)._NSGetExecutablePath(buffer, ctypes.byref(size)) != 0:
            raise RuntimeError("Could not find the OrcaSlicer app.")
        app = os.path.realpath(os.fsdecode(buffer.value)).split(".app/")[0] + ".app"
        return ["/usr/bin/open", "-a", app, LINK]
    # OrcaSlicer only looks for --single-instance after "--". With it, the launched copy passes the link
    # to this one and exits, whatever "Allow only one OrcaSlicer instance" says in Preferences.
    return [os.path.realpath("/proc/self/exe"), "--", "--single-instance", LINK]


OPEN = open_command()


def run_command():
    code = subprocess.Popen(OPEN).wait(timeout=30)
    # On Linux the launched copy exits with an error code once it has passed the link on.
    if code != 0 and sys.platform == "darwin":
        raise RuntimeError(f"macOS could not pass the plaque to OrcaSlicer (code {code}).")


def tell_window():
    """Windows: sends the link to this OrcaSlicer's main window, the way a second copy of the app would."""
    from ctypes import wintypes

    class CopyData(ctypes.Structure):
        _fields_ = [("kind", ctypes.c_size_t), ("size", wintypes.DWORD), ("data", ctypes.c_void_p)]

    visitor = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    user32 = ctypes.WinDLL("user32", use_last_error=True)
    user32.EnumWindows.argtypes = [visitor, wintypes.LPARAM]
    user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
    user32.GetPropW.argtypes = [wintypes.HWND, wintypes.LPCWSTR]
    user32.GetPropW.restype = wintypes.HANDLE
    user32.SendMessageTimeoutW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, ctypes.c_void_p,
                                           wintypes.UINT, wintypes.UINT, ctypes.c_void_p]
    user32.SendMessageTimeoutW.restype = ctypes.c_ssize_t
    windows = []

    def visit(window, _):
        owner = wintypes.DWORD()
        user32.GetWindowThreadProcessId(window, ctypes.byref(owner))
        if owner.value == os.getpid() and user32.GetPropW(window, "Instance_Hash_Major"):  # only the main window has it
            windows.append(window)
        return True

    user32.EnumWindows(visitor(visit), 0)
    if not windows:
        raise RuntimeError("Could not find the OrcaSlicer window.")
    text = ctypes.create_unicode_buffer(f"orca-slicer;{LINK}")  # a command line: the app, then what to open
    data = CopyData(1, ctypes.sizeof(text), ctypes.addressof(text))
    WM_COPYDATA, SMTO_NORMAL = 0x004A, 0
    if not user32.SendMessageTimeoutW(windows[0], WM_COPYDATA, 0, ctypes.byref(data), SMTO_NORMAL, 30000, None):
        raise RuntimeError("OrcaSlicer did not answer. Try again.")


def hand_over(model):
    """Serves the model once, on this computer only, while OrcaSlicer fetches it."""
    fetched = threading.Event()

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path != "/" + MODEL_NAME:
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header("Content-Type", "model/3mf")
            self.send_header("Content-Length", str(len(model)))
            self.end_headers()
            self.wfile.write(model)
            fetched.set()

        def log_message(self, *args):
            pass

    class Server(TCPServer):
        allow_reuse_address = not WINDOWS  # there it would let two programs share the port

    with Server(("127.0.0.1", PORT), Handler) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            if WINDOWS:
                tell_window()
            else:
                run_command()
            if not fetched.wait(30):
                raise RuntimeError("OrcaSlicer did not pick the plaque up. Try again.")
        finally:
            server.shutdown()


# ---- what the page needs to know about the open project ----

def as_list(value):
    if value is None:
        return []
    return list(value) if isinstance(value, (list, tuple)) else [v for v in str(value).replace(",", ";").split(";") if v]


def printer():
    """The loaded filaments, the number of nozzles and the bed size. Call it on the UI thread."""
    bundle = orca.host.preset_bundle()
    names = list(bundle.current_filament_preset_names())
    filaments = []
    for i, color in enumerate(as_list(bundle.full_config_value("filament_colour"))):
        color = str(color).strip().strip('"')
        ok = color.startswith("#") and len(color) >= 7
        filaments.append({"hex": color[:7].upper() if ok else "#A7AEB2", "name": names[i] if i < len(names) else ""})
    bed = None
    try:
        corners = [[float(n) for n in str(p).lower().split("x")] for p in as_list(bundle.full_config_value("printable_area"))]
        bed = [max(c[i] for c in corners) - min(c[i] for c in corners) for i in (0, 1)]
    except (ValueError, IndexError):
        pass  # an odd bed only loses the size warning
    return {"filaments": filaments, "nozzles": max(1, len(as_list(bundle.full_config_value("nozzle_diameter")))), "bed": bed}


def free_name(folder, name):
    """The name, or "name 2" and so on, so saving never replaces a file."""
    stem, ext = os.path.splitext("".join(c for c in name if c.isalnum() or c in " -_."))
    path, n = os.path.join(folder, stem + ext), 1
    while os.path.exists(path):
        n += 1
        path = os.path.join(folder, f"{stem} {n}{ext}")
    return path


class Studio(orca.pages.PagesPluginCapabilityBase):
    def get_name(self):
        return "Qrca"

    def get_ui(self):
        return gzip.decompress(base64.b64decode(PAGE)).decode("utf-8")

    def get_icon(self):
        path = os.path.join(orca.host.plugin.storage(), "qrca-tab.svg")
        with open(path, "w", encoding="utf-8") as f:
            f.write(f'<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 100 100"><path d="{MARK}" fill="#FFFFFF" fill-rule="evenodd"/></svg>')
        return path

    def state_file(self):
        return os.path.join(orca.host.plugin.storage(), "studio.json")

    def plate_in_use(self):
        try:
            return orca.host.model().object_count() > 0
        except Exception:
            return False

    def printer_now(self):
        try:
            return printer()
        except Exception:  # the page still works, only without the loaded filaments
            traceback.print_exc()
            return {"filaments": [], "nozzles": 1, "bed": None}

    # Called on the UI thread when the page posts, so anything slow goes to a thread.
    def on_message(self, message):
        command = message.get("cmd") if isinstance(message, dict) else None
        if command == "hello":
            state = None
            try:
                with open(self.state_file(), encoding="utf-8") as f:
                    state = json.load(f)
            except (OSError, ValueError):
                pass  # first run, or a damaged file: start fresh
            self.post_message({"cmd": "init", "version": VERSION, "state": state, "printer": self.printer_now()})
        elif command == "printer":
            self.post_message({"cmd": "printer", "printer": self.printer_now()})
        elif command == "reader":
            self.post_message({"cmd": "reader", "file": READER.replace("\n", "")})
        elif command == "state":
            path = self.state_file()
            with open(path + ".new", "w", encoding="utf-8") as f:
                json.dump(message["state"], f)
            os.replace(path + ".new", path)
        elif command == "add":
            message["shared"] = self.plate_in_use()
            self.work(self.add, message)
        elif command == "save":
            self.work(self.save, message)

    def work(self, job, message):
        def run():
            try:
                reply = {"ok": True, "text": job(message)}
            except Exception as error:
                traceback.print_exc()
                reply = {"ok": False, "text": str(error) or type(error).__name__}
            self.post_message({"cmd": "done", **reply})
        threading.Thread(target=run, daemon=True).start()

    def add(self, message):
        hand_over(base64.b64decode(message["file"]))
        text = "Sent to Prepare."
        if message["shared"]:
            text += " If OrcaSlicer asks, keep “Import geometry only”. The plaque lands in the middle of the bed, so arrange the plate afterwards."
        if message.get("swapAt"):
            text += f" After slicing, add a pause at the layer where the dots begin, just above {message['swapAt']:g} mm."
        return text

    def save(self, message):
        path = free_name(DOWNLOADS, message["name"])
        with open(path, "wb") as f:
            f.write(base64.b64decode(message["file"]))
        return f"Saved {os.path.basename(path)} to Downloads."


@orca.plugin
class Qrca(orca.base):
    def register_capabilities(self):
        orca.request_permissions(
            process=[repr(OPEN)] if OPEN else [],
            network=["http://127.0.0.1"],
            threading=True,
            fs_readwrite=[os.path.join(DOWNLOADS, "*")],
        )
        orca.register_capability(Studio)


# The studio page: HTML, gzipped, base64.
PAGE = """
__PAGE__
"""

# The QR code reader for the scan check: WebAssembly, gzipped, base64.
READER = """
__READER__
"""

__NOTICES__
