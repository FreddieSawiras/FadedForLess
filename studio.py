"""Streamlit bridge. No database rows or credentials are accepted from the UI."""
from pathlib import Path
import streamlit as st
import ffl_performance

# Extend the existing versioned image route with the studio's public hero.
ffl_performance.PUBLIC = ffl_performance.PUBLIC.union({"studio.jpg"})

ROOT = Path(__file__).parent
theme = (ROOT / "theme.css").read_text(encoding="utf8")
component = st.components.v2.component(
    "ffl_studio", html='<div id="ffl"></div>',
    css=(ROOT / "studio.css").read_text(encoding="utf8"),
    js=(ROOT / "studio.js").read_text(encoding="utf8")
)

def capture():
    action = st.session_state["studio_shell"].action
    if isinstance(action, dict):
        st.session_state["_studio_action"] = action

def render(data):
    component(data=data, key="studio_shell", on_action_change=capture)
