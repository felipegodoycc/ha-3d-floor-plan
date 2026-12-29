"""The files of the home. They run without Home Assistant: __init__.py, which needs it, is not loaded."""

import importlib
import json
from pathlib import Path
import sys
import types

import pytest

SOURCE = Path(__file__).parent.parent / "custom_components" / "floor_plan_3d"
package = types.ModuleType("floor_plan_under_test")
package.__path__ = [str(SOURCE)]
sys.modules[package.__name__] = package
files = importlib.import_module(f"{package.__name__}.files")

GLB = b"glTF\x02\x00\x00\x00" + b"model"


def home(clean=False, **extra):
    return json.dumps({"rooms": [{"id": "a", "area": [0, 0, 3, 3]}], "scan": {"clean": clean}, **extra}).encode()


def put(folder, name, data):
    path = folder / name
    path.write_bytes(data)
    return path


@pytest.fixture
def target(tmp_path):
    return tmp_path / "kept"


@pytest.fixture
def uploads(tmp_path):
    folder = tmp_path / "uploads"
    folder.mkdir()
    return folder


def error(call, *args):
    with pytest.raises(files.InvalidFile) as raised:
        call(*args)
    return str(raised.value)


def test_check_home_returns_a_valid_home():
    assert files.check_home(home())["rooms"][0]["id"] == "a"


@pytest.mark.parametrize(
    ("data", "key"),
    [
        (b"{not json", "home_not_json"),
        (b"", "home_not_json"),
        (b"[]", "home_no_rooms"),
        (b'"rooms"', "home_no_rooms"),
        (b"{}", "home_no_rooms"),
        (b'{"rooms": []}', "home_no_rooms"),
        (b'{"rooms": "a"}', "home_no_rooms"),
        (b'{"rooms": [{"id": "a"}, 3]}', "home_no_rooms"),
    ],
)
def test_check_home_refuses_what_cannot_be_drawn(data, key):
    assert error(files.check_home, data) == key


def test_check_home_refuses_more_than_the_limit():
    assert error(files.check_home, b" " * (files.MAX_HOME + 1)) == "home_too_large"


def test_check_model(uploads, monkeypatch):
    assert files.check_model(put(uploads, "ok.glb", GLB)) is None
    assert error(files.check_model, put(uploads, "text.glb", b"not a model at all")) == "model_not_glb"
    assert error(files.check_model, put(uploads, "gltf1.glb", b"glTF\x01\x00\x00\x00")) == "model_not_glb"
    assert error(files.check_model, put(uploads, "short.glb", b"glTF")) == "model_not_glb"
    monkeypatch.setattr(files, "MAX_MODEL", 4)
    assert error(files.check_model, put(uploads, "big.glb", GLB)) == "model_too_large"


def test_save_with_nothing_changes_nothing(target):
    files.save(target, None, None)
    assert not target.exists()


def test_save_a_model_needs_its_home(target, uploads):
    assert error(files.save, target, None, put(uploads, "m.glb", GLB)) == "model_without_home"
    assert not target.exists()


def test_save_checks_the_pair_before_writing(target, uploads):
    clean, plain = put(uploads, "clean.json", home(True)), put(uploads, "plain.json", home(False))
    model = put(uploads, "m.glb", GLB)
    assert error(files.save, target, clean, None) == "home_needs_model"
    assert error(files.save, target, plain, model) == "model_not_clean"
    assert error(files.save, target, clean, put(uploads, "bad.glb", b"nope nope nope")) == "model_not_glb"
    assert error(files.save, target, put(uploads, "bad.json", b"{"), None) == "home_not_json"
    assert not target.exists()


def test_save_a_home_and_its_model(target, uploads):
    files.save(target, put(uploads, "h.json", home(True)), put(uploads, "m.glb", GLB))
    assert (target / files.HOME).read_bytes() == home(True)
    assert (target / files.MODEL).read_bytes() == GLB
    assert sorted(path.name for path in target.iterdir()) == [files.HOME, files.MODEL]


def test_a_new_home_without_a_model_removes_the_old_model(target, uploads):
    files.save(target, put(uploads, "h.json", home(True)), put(uploads, "m.glb", GLB))
    files.save(target, put(uploads, "new.json", home(False)), None)
    assert (target / files.HOME).read_bytes() == home(False)
    assert not (target / files.MODEL).exists()


def test_a_failed_save_leaves_the_old_home_complete(target, uploads, monkeypatch):
    files.save(target, put(uploads, "h.json", home(True)), put(uploads, "m.glb", GLB))
    before = {path.name: path.read_bytes() for path in target.iterdir()}

    def full_disk(*_):
        raise OSError("no space left")

    monkeypatch.setattr(files.shutil, "copyfile", full_disk)
    with pytest.raises(OSError):
        files.save(target, put(uploads, "n.json", home(True, name="new")), put(uploads, "n.glb", GLB + b"new"))
    assert {path.name: path.read_bytes() for path in target.iterdir()} == before


def test_remove_goes_back_to_the_example_and_can_repeat(target, uploads):
    files.save(target, put(uploads, "h.json", home(True)), put(uploads, "m.glb", GLB))
    files.remove(target)
    assert list(target.iterdir()) == []
    files.remove(target)
    files.remove(target / "never-existed")
