# Attribution

## Body model

The 3D body model is derived from **Z-Anatomy** (https://github.com/Z-Anatomy), itself derived from **BodyParts3D** (The Database Center for Life Science, Japan). Both are licensed **CC BY-SA 4.0**. The exported model files (`app/public/model/body.glb`, `body.parts.json`) are distributed under the same license, with changes (decimation, layer grouping, export to glTF) described in `assets/model/CHANGES.md`.

- Z-Anatomy: https://github.com/Z-Anatomy/Models-of-human-anatomy
- BodyParts3D: https://lifesciencedb.jp/bp3d/ (CC BY-SA 2.1 JP, relicensed through Z-Anatomy under CC BY-SA 4.0)

## Vocabulary

Pain descriptors in `core/i18n/descriptors.json` are a subset of the McGill Pain Questionnaire vocabulary (Melzack, 1975), grouped as the questionnaire groups them. The export section order follows the SOCRATES pain-history mnemonic.

## Built with

Built with Claude (Anthropic) as a pair, from design to code. All decisions and all responsibility are the author's.

## Rendering

The production model and the three portrait previews in docs/ are derived from
the above Z-Anatomy asset, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/).
Surface shading, vertex welding and compression are described in assets/model/CHANGES.md.
The browser uses the meshoptimizer decoder bundled with Three.js.
MIT License

Copyright (c) 2016-2026 Arseny Kapoulkine

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
