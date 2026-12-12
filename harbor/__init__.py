# Make this directory a package that merges with the installed Harbor package,
# so `harbor.routed_pi` (ours) and `harbor.agents` (installed) both resolve.
from pkgutil import extend_path

__path__ = extend_path(__path__, __name__)

try:
    from importlib.metadata import version as _version

    __version__ = _version("harbor")
except Exception:  # pragma: no cover - metadata may be absent
    __version__ = "0.0.0"
