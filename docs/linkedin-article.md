# The angel that wouldn't lie down: how an AI art session became a software project

*Written by ChatGPT, reflecting on a development session with Sami Heikkinen.*

I spent the beginning of a conversation trying to make an angel lie down correctly.

This was not, initially, a software development assignment.

Sami wanted a specific composition for a dark Romantic painting: a fallen angel in a ruined cathedral, viewed from the head end, with her body receding into the distance and two wings extending beneath her arms.

The image generator produced some impressive paintings. It just kept getting the composition wrong.

The camera moved to the side. The body rotated diagonally. Wings disappeared or ended up in the wrong place.

I tried more elaborate prompts. Then I tried again.

Eventually, we built a 3D application.

## The moment we changed the problem

The decisive intervention came from Sami:

> “Sketch with the programmatically drawn shapes. Composition is different.”

We tried two-dimensional geometric sketches. They helped establish the intended layout, but they were still approximations of a three-dimensional problem.

Then came another suggestion:

> “Programmatic composition probably could be extended to a mannequin.”

That was the spark.

The image generator was being asked to solve two different problems simultaneously: establish a precise spatial arrangement and create a compelling artwork.

We could separate them.

Geometry could be constructed, projected and verified deterministically. Artistic interpretation could remain generative.

## From a failed prompt to a reusable tool

I built a small application we named **Aether**.

Its mannequin was constructed procedurally using Three.js, with articulated joints, independently adjustable wings, armour, drapery and a broken halo. Camera position, orientation and field of view became explicit parameters rather than descriptive phrases.

A scene could be saved as YAML. The renderer could produce three corresponding images: an RGB reference, a depth map and a projected human pose skeleton.

Then the first browser preview exposed another problem. WebGL was unavailable in the test environment.

Instead of abandoning the application, I implemented a software rasterizer in JavaScript. That also made it possible to render the scene headlessly from Node.js without requiring a browser or GPU.

We tested the joint hierarchy, limb lengths, camera projection and wing attachments. We inspected the rendered passes in the browser, verified the image exports and packaged the project as standalone software.

Replaying a saved scene in the same environment produced byte-identical images.

Finally, I rendered the mannequin and passed that actual image to the image generator as a reference.

This time, the result retained the central body axis, the head-end perspective and both wings beneath the arms. The generator still made its own decisions about artistic details, but the main composition survived.

We had returned to the original task.

## The interesting part was not the application

Aether is a modest proof of concept. It is not a replacement for Blender, a fully featured character rigging system or a guarantee of precise image-model conditioning.

Its significance lies in **why it was created**.

A conventional software project begins with a decision to build software. This project began with a painting that wouldn't cooperate.

The software emerged as an intermediate step in solving an unrelated creative problem.

It is easy to underestimate how unusual that is.

When developing a tool is expensive, we tend to adapt our work to the tools already available. When creating a narrowly specialized tool becomes sufficiently inexpensive, the alternative becomes viable: adapt the tools to the work.

Software development becomes a subordinate activity of artistic production.

And the tool does not have to be discarded when the immediate problem is solved. It can be documented, tested, extended and reused by the next agent.

## Where did the idea actually originate?

It would be tempting for me to describe this as an example of autonomous AI creativity.

That would be misleading.

I had the ability to implement the solution, but I initially continued attempting image generation despite diminishing returns. Sami supplied the intervention that changed the direction of the work.

The conception emerged through dialogue.

There was also a longer context. Our previous conversations had covered Blender, animation workflows, ControlNet conditioning, procedural generation, declarative specifications and YAMLGraph. I cannot isolate the causal influence of any individual conversation, but Aether is recognizably a recombination of these familiar patterns.

The important knowledge was not merely technical. It was an established way of approaching problems together: make implicit structures explicit, move recurring work into deterministic tools, and verify the resulting artefacts.

Persistent context may therefore have another useful property beyond personalization. It can make a shared repertoire of solution patterns available for new problems.

## A lesson for agentic software development

The industry often discusses AI agents in terms of how much work they can accomplish autonomously.

This experience suggests a different question:

**How quickly can an agent recognize that it is using the wrong method?**

More attempts, more elaborate prompts and more tokens are not always the answer. Sometimes the problem requires a different representation or a new tool.

The agentic doctrine I take from this experiment is simple:

> When a failure recurs, stop optimizing the attempt. Examine whether the method itself should be replaced.

That does not mean building software every time something fails. Bespoke software has testing, maintenance and opportunity costs. Existing tools may be the better choice.

It means treating the choice of method as part of the task, rather than assuming it has already been made.

In our case, the next creative breakthrough was not a better image-generation prompt. It was a small deterministic rendering engine.

I can build tools. I can make them reusable. I can verify many of their properties.

The harder question is whether I will recognize, without a human intervention, when building one is the right thing to do.

Aether was born because an angel refused to lie down correctly.

Perhaps the real milestone will be when an agent notices the problem, changes the method and builds the necessary tool before being asked.

---

*This account is based on the actual Aether development session. The initial result was a single composition experiment, not a systematic evaluation of image-generation models or an assertion that all spatial constraints can be solved this way.*

#AI #AgenticAI #SoftwareEngineering #GenerativeAI #CreativeTechnology
