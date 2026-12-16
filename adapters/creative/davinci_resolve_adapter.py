"""
JottingLabs DaVinci Resolve Python Scripting Adapter
Requires DaVinci Resolve running locally with External Scripting enabled.
"""
import sys


def create_resolve_timeline(project_name: str, timeline_name: str):
    try:
        import DaVinciResolveScript as dvr
    except ImportError as exc:
        raise RuntimeError(
            "DaVinciResolveScript module not found. Ensure DaVinci Resolve scripting environment paths are configured."
        ) from exc

    resolve = dvr.scriptapp("Resolve")
    if resolve is None:
        raise RuntimeError("DaVinci Resolve application is not running or external scripting is disabled.")
    pm = resolve.GetProjectManager()
    project = pm.CreateProject(project_name) or pm.GetCurrentProject()
    media_pool = project.GetMediaPool()
    timeline = media_pool.CreateEmptyTimeline(timeline_name)
    return {"project": project.GetName(), "timeline": timeline.GetName() if timeline else None}


if __name__ == "__main__":
    print(create_resolve_timeline("JottingLabs_Studio", sys.argv[1] if len(sys.argv) > 1 else "Master_Cut"))
