"""Owner-only controls: local date/time selection, server-confirmed changes."""
from pathlib import Path
import streamlit as st

ROOT = Path(__file__).parent
component = st.components.v2.component(
    "ffl_owner_panel",
    html='<div id="owner-panel"></div>',
    css=(ROOT / "owner_panel.css").read_text(encoding="utf8"),
    js=(ROOT / "owner_panel.js").read_text(encoding="utf8"),
)

def capture(key):
    action = st.session_state[key].action
    if isinstance(action, dict):
        st.session_state["_" + key + "_request"] = action

def render_calendar(data):
    component(data=data, key="owner_calendar_panel",
              on_action_change=lambda: capture("owner_calendar_panel"))

def render_hours(data):
    component(data=data, key="owner_hours_panel",
              on_action_change=lambda: capture("owner_hours_panel"))
