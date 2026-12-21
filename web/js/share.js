// Android "Share → Job Autopilot" lands here (manifest share_target); hand the shared page to the app.
location.replace(`./#add?${new URLSearchParams(location.search).toString()}`);
