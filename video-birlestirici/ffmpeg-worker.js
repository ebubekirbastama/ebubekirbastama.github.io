// Static module import ensures the FFmpeg worker message handler is ready
// before Chrome starts dispatching render requests.
import 'https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.15/dist/esm/worker.js';
