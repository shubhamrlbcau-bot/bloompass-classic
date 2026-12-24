# BloomPass Classic

A browser tool for estimating visible yellow tomato flowers from a moving camera. It follows the same bloom across video frames, assigns a numbered box and groups the counts by field plot. Designed for a single pass over a tomato row.

**Try it in under a minute.** Open `index.html` in Chrome or Edge and click **Try a sample flight**. The example has three plots and two preset boundaries. Compare the output to the 11, 12 and 14 drawn flowers in the plots. The first page uses a separate AI-generated illustration with example boxes. The simulated video runs the actual color filter.

## Use a drone video

1. Choose a top-down video of a single row, preferably H.264 MP4. The browser must support the recording's codec. The app reads the file on your device.
2. Open **Settings**. Choose whether the row runs vertically or horizontally in the picture. Narrow the centered band to exclude neighboring rows. If useful, show the center line.
3. Press **Play**. Pause to inspect any questionable box. Click the box to exclude that ID across the video. Click its crossed-out box again to restore it.
4. When you can see a gap between plots, press **B** or choose **Mark boundary**. Playback pauses. Click the gap in the preview. BloomPass looks for the moment when the gap crosses the yellow line, even if it has already passed the center.
5. Check the preview. If the estimate is off or the camera motion is unclear, use the slider or the **−0.1 s** and **+0.1 s** buttons to align the gap manually. The left and right arrow keys also work. Choose **Save boundary** and press **Play** to resume at the original position. You can click any later plot’s start time to adjust its boundary or click its name to enter a field ID.
6. Finish playback and choose **Export CSV**. Set a row name. Select plot totals, per-flower records, both, or frame boxes. Export before reloading or changing the video. For a complete report, export at the end of the clip.

Results are estimates. A useful first check is to hand-count a short clip, compare flower IDs one by one, and inspect missed blooms and duplicate IDs separately. Repeat with different plots and lighting before using counts as a research measurement. This release counts yellow flower candidates only. It does not count green fruit.

## How it works

- **Detection.** The browser reads each selected frame into a canvas at up to 1,600 pixels on its longest side. A red, green and blue color test finds bright yellow pixels. Connected regions are filtered by size, shape and nearby foliage. A check for orange markers reduces detections on paint and flags. Close flecks may be merged.
- **Camera motion.** A coarse-to-fine grayscale comparison estimates how far the canopy shifted. The tracker predicts where each active ID should appear, then matches nearby regions by position and size. Each track and each region can participate in one match per frame.
- **Counting.** In a real video a track needs at least three observations spanning 0.16 seconds. The default sampling rate is 10 frames per second of video. In the animated demonstration the tracker uses two observations at 12 frames per second, including a duplicate first frame to show initial IDs. Seeking over existing results does not allocate new IDs.
- **Plots.** A confirmed track belongs to the plot active when the track was nearest the center line. A boundary or another sighting can update that assignment. Review plots near gaps after playback. You select the gap and confirm the time. A separate preview reads nearby frames and measures camera motion along the row to suggest the crossing time. It does not advance the flower tracker. Changing a boundary can reassign flowers while preserving their IDs and the row total.
- **Limits.** Yellow leaves, residue and flags can create false positives. Small blooms may disappear during resizing. Nearby flowers can merge. Blur, wind, abrupt changes of height, rotations, occlusion and backtracking can break a track or generate a duplicate. A single translation cannot describe all camera movement. No field accuracy is claimed.

## Export and privacy

Summary rows report plot totals, row totals, settings, elapsed time and completion. Flower rows report ID, first and last sightings, closest approach to the center and exclusion status. Frame rows use analysis-pixel coordinates from the top left. A briefly predicted box may appear when a flower is obscured. Times are seconds from the beginning of the clip. A partial export during replay can use plot assignments updated by later observations.

The site serves static files. No account, model download, external analytics, API key or upload service is needed. A browser object URL references your selected file. The app retains track history in memory so longer or denser videos use more memory. Browser support, decoding speed, available memory and video length matter. Start with a short extract before attempting a long flight. The optional clip recorder saves a silent preview without boxes. It is intended for inspection, not precise extraction of original frames.

CSV files contain the video filename and any row or plot labels you provide. Inspect these before sharing. Keep recordings, exported data and credentials out of a public repository.

## Learn from the source

| File | What to look for |
| --- | --- |
| [index.html](index.html) | Page structure, upload input, canvas and dialogs |
| [style.css](style.css) | Layout, typography and small screens |
| [app.js](app.js) | Opening a file, sampling frames, displaying IDs, plot markers and CSV export |
| [boundary.js](boundary.js) | Finding the center crossing of a selected gap and checking the time |
| [vision.js](vision.js) | Color filtering, camera shift, track matching and plot assignment |
| [field.js](field.js) | The repeatable artificial field used by the sample flight |
| [test.cjs](test.cjs) | Reproducible checks with synthetic inputs |

No build step is required. To run the optional checks, install Node.js 18 or newer and run `node test.cjs` in this directory.

**First exercise.** In the sample flight, pause and click one numbered box. The total should drop by one. Click it again to restore the ID. Then look for `function correct` in `app.js` and `function summarize` in `vision.js` to see how the action changes the total.

**Boundary exercise.** In the sample flight, click the start time of Plot 02. Move the slider to about 00:05.6. Click the white stripe above the yellow line. Check that the two lines meet near 00:06.6, then choose **Cancel** to keep the preset time.

## Publish on GitHub Pages

1. Create a public repository called `bloompass-classic` at [github.com/new](https://github.com/new). Leave the generated README and license options off because both are supplied here.
2. In the empty repository, choose **uploading an existing file**. If the repository has a file list, choose **Add file → Upload files**. Upload the extracted project files together so `index.html` appears at the top level. Do not upload the ZIP or your field videos.
3. Commit the files to the default branch. Go to **Settings → Pages**. Select **Deploy from a branch**, choose the default branch (usually `main`) and **/(root)**, then **Save**.
4. Use **Visit site** once deployment finishes. Check the sample in a signed-out browser. The page address normally follows `https://USERNAME.github.io/bloompass-classic/`. If you rename your account, check the new address before sharing it.

[GitHub's file upload guide](https://docs.github.com/en/repositories/working-with-files/managing-files/adding-a-file-to-a-repository) · [Pages configuration](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## License

[MIT](LICENSE). The project includes an illustrative flower image and a synthetic practice flight. It contains no real field recordings.
