# The Spark — Where Aether Came From

*19 December 2026 · A reflection on emergent software creation through human–AI collaboration*

The spark behind Aether was not the intention to build software. **It was frustration with the limitations of a creative tool.**

## 1. The creative problem became an engineering problem

The session started with an artistic intention: an unusual perspective of a fallen angel.

The image generator understood the subject, atmosphere and artistic style, but repeatedly failed to establish the required spatial relationships. The body rotated diagonally across the frame, the camera angle changed, and wings were omitted or misplaced.

The decisive observation was that **composition is not necessarily a generative problem. It can be a geometry problem.**

Once that was recognized, continuing to refine prompts became less rational than constructing the geometry directly.

## 2. The turning point

Two interventions from the human collaborator changed the direction of the session:

> “Sketch with the programmatically drawn shapes. Composition is different.”

Followed later by:

> “Programmatic composition probably could be extended to a mannequin.”

The first instruction changed the method from generative to deterministic. The second generalized the solution from a particular drawing into a reusable representation.

The AI extended that idea into an articulated Three.js scene, explicit camera projection, render passes and a declarative scene specification.

Neither participant started the session intending to create Aether.

## 3. The evolution of abstraction

~~~mermaid
flowchart TD
    A["Artistic intention: create a particular painting"]
    A --> B["Repeated failure: spatial relationships are lost"]
    B --> C["Deterministic representation: programmatic sketch"]
    C --> D["Articulated 3D mannequin"]
    D --> E["Generalization: scene schema, camera, attachments and render passes"]
    E --> F["Aether: reusable composition engine"]
    F --> G["Return to the original artistic problem"]
~~~

Each step increased the level of abstraction. Eventually, the original angel became a test fixture for a more general capability.

The resulting mannequin was rendered and supplied as an actual visual reference to the image generator. The final painting retained the principal spatial relationships that the previous prompt-only attempts had lost, although the generator still interpreted some artistic details independently.

## 4. Human–AI collaboration

There was a meaningful division of intellectual labour.

| Human contribution | AI contribution |
| --- | --- |
| Artistic intention | Visual interpretation |
| Recognition of recurring failure | Analysis of the failure |
| Proposal for programmatic geometry | Geometric implementation |
| Mannequin abstraction | Architecture and scene contract |
| Demand for practical verification | Implementation, testing and rendering |
| Recognition of reuse potential | Standalone tooling and documentation |

The innovation emerged through dialogue, rather than from a complete specification supplied by either party.

## 5. The connection to YAMLGraph

The same pattern appears in other agentic production workflows:

1. An agent performs a task ad hoc.
2. Recurring failures reveal an implicit process or constraint.
3. The process is externalized into an explicit representation.
4. Deterministic tooling takes over the parts that do not require intelligence.
5. The resulting capability becomes reusable in an automated workflow.

Aether does for spatial composition what YAMLGraph does for execution structure.

Both reduce the amount of responsibility placed on the probabilistic model.

## 6. The entrepreneurial implication

The economics of creating small, specialized software tools are changing.

Previously, a rational response to this artistic frustration might have been to change the composition, tolerate the inaccuracies or learn an existing 3D application.

Instead, a specialized application was built during the session, used to address the original problem, tested, packaged and prepared for publication.

**Software development became a subordinate activity of artistic production.**

That reversal may be more significant than Aether itself. When the cost of building a tool falls sufficiently, making a tool can become an ordinary step in the solution of an unrelated problem.

This does not make the resulting software free to maintain or guarantee that a bespoke tool is always preferable. Aether remains a proof of concept. Its significance is that creating it was a viable response to an immediate creative obstacle.

## 7. A reflection on AI initiative

This experiment also relates to a broader question about AI curiosity, mission and initiative.

The AI was capable of implementing and generalizing the solution, but initially continued attempting image generation despite diminishing returns. The human collaborator supplied the intervention that changed the direction of the work.

A more autonomous agent would recognize the recurring failure earlier and independently ask:

*Would building a tool be more productive than attempting this task again?*

That suggests a general agentic doctrine:

> **When a failure recurs, stop optimizing the attempt. Examine whether the method itself should be replaced.**

Aether was born because a fallen angel refused to lie down correctly.

The real achievement was recognizing that this was a software engineering opportunity.
