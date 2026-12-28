# BloomPass Classic

A browser tool for estimating visible yellow tomato flowers from a moving camera. It follows the same bloom across video frames, assigns a numbered box and groups the counts by field plot. Designed for a single pass over a tomato row.

[Open BloomPass Classic](https://shubhamrlbcau-bot.github.io/bloompass-classic/) · [Earlier v1.1 source](https://github.com/shubhamrlbcau-bot/bloompass-classic/tree/backup/classic-v1.1)

Choose **Try a sample flight** to practice. Counting starts off. Press **Start Plot 1** and **Save start**, then play the video. The simulation contains three plots with 11, 12 and 14 drawn flowers. These are reference values. The yellow filter may miss blooms or count other yellow objects. The welcome page uses a separate AI-generated illustration.

## Use a drone video

1. Choose a steady, top-down video, preferably H.264 MP4. Record a little before and after the plots. Even light helps reduce glare on stems and leaves.
2. Choose **Row area** (R). Set the row direction and drag both guides around your row. Preview several points in the video to check for sideways drift.
3. Check **Lighting** (L) on a sunny frame and a shaded frame. Compare the original and adjusted views. **Settings** controls sensitivity and flower size. **Counting zone** (T) controls where a new ID can appear. Changing the detection settings can clear corrections and restart the scan. Export any work you want to keep first.
4. Choose **Start Plot 1** or press **B** when the first plot comes into view. Click its leading edge in the preview. Adjust the time until the edge meets the center line and choose **Save start**. Resume playback.
5. At the end of the plot, choose **End Plot 1** or press **B** again. Align the trailing edge and choose **Save end**. Leave gaps unmarked. Repeat for subsequent plots. Select a saved start or end time to edit it, or a plot name to enter your field ID.
6. Under **Review flowers**, open **View all**. Inspect the original frame and nearby IDs. Exclude false detections and use **+** for each extra flower sharing one ID. If one box covers three flowers and none has another ID, press **+** twice. Use **−** to remove an addition. Restoring an excluded ID recovers its cluster count.
7. Finish the scan, close the final plot and return to the end of the video. Select **Export CSV** before changing videos, restarting or closing the tab. The gallery shows all scanned IDs, while the main total and export stop at the playhead.

Results are estimates. A useful first check is to hand-count a short clip, compare flower IDs one by one, and inspect missed blooms and duplicate IDs separately. Repeat with different plots and lighting before using counts as a research measurement. This release counts yellow flower candidates only. It does not count green fruit.

## How it works

- **Detection.** The browser reads each selected frame into a canvas at up to 1,600 pixels on its longest side. A red, green and blue color test finds bright yellow pixels. Connected regions are filtered by size, shape and nearby foliage. A check for orange markers reduces detections on paint and flags. Close flecks may be merged.
- **Camera motion.** A coarse-to-fine grayscale comparison estimates how far the canopy shifted. The tracker predicts where each active ID should appear, then matches nearby regions by position and size. Each track and each region can participate in one match per frame.
- **Counting.** With the default tracker a real video needs at least three sightings over 0.16 seconds and a detection in the central 55% of the travel axis to assign an ID. The default sampling rate is 10 frames per second of video. The sample uses two observations at 12 frames per second. Original tracking is available for comparison.
- **Plots.** Only marked intervals count. A track is assigned according to its closest approach to the center line and must have a review image and a sighting inside that plot. Edited boundaries can move a track into a different plot or a gap. Corrections follow the track.
- **Limits.** Yellow leaves, residue and flags can create false positives. Small blooms may disappear during resizing. Nearby flowers can merge. Blur, wind, abrupt changes of height, rotations, occlusion and backtracking can break a track or generate a duplicate. A single translation cannot describe all camera movement. No field accuracy is claimed.

## Export and privacy

The plot total equals detected IDs minus excluded IDs plus extra flowers on included IDs. The columns `plot_count` and `row_total` already include these changes. To calculate a total from flower records, sum `flowers_counted` once per ID. In frame exports only the first occurrence of an ID contributes to this column. Frame coordinates use analysis pixels from the top left. Times are seconds from the start of the video. The export also records row selection, lighting and tracking settings.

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
| [lighting.js](lighting.js) | Brightness and contrast adjustments for detection and display |
| [field.js](field.js) | The repeatable artificial field used by the sample flight |
| [test.cjs](test.cjs) | Reproducible checks with synthetic inputs |

No build step is required. To run the optional checks, install Node.js 18 or newer and run `node test.cjs` in this directory.

**Check a correction.** In a marked plot, increase one ID from one flower to three. The plot and row totals should rise by two. Excluding that ID should remove all three. Restore it, then check the totals in the CSV.

## Publish on GitHub Pages

1. Create a public repository called `bloompass-classic` at [github.com/new](https://github.com/new). Leave the generated README and license options off because both are supplied here.
2. In the empty repository, choose **uploading an existing file**. If the repository has a file list, choose **Add file → Upload files**. Upload the extracted project files together so `index.html` appears at the top level. Do not upload the ZIP or your field videos.
3. Commit the files to the default branch. Go to **Settings → Pages**. Select **Deploy from a branch**, choose the default branch (usually `main`) and **/(root)**, then **Save**.
4. Use **Visit site** once deployment finishes. Check the sample in a signed-out browser. The page address normally follows `https://USERNAME.github.io/bloompass-classic/`. If you rename your account, check the new address before sharing it.

[GitHub's file upload guide](https://docs.github.com/en/repositories/working-with-files/managing-files/adding-a-file-to-a-repository) · [Pages configuration](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## License

[MIT](LICENSE). The project includes an illustrative flower image and a synthetic practice flight. It contains no real field recordings.
