// Template definition
const template = document.createElement("template");
template.innerHTML = `
  <style>

    :host {
      display: block;
      /* width: 100%; */
    }

    fieldset {
      border: 1px solid var(--border);
      border-radius: var(--radius);
      /* margin: 0 0.5em; */
      display: flex;
      flex-direction: column;
      gap: 16px;
      /* height: 100%; */
    }
    legend {
      padding: 0 8px;
      color: var(--text-muted);
      font-size: 0.9em;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    .tree-panel {
      /* padding: 10px; */
      margin: 0px;
      font-family: var(--font-mono);
      color: var(--text-main);
      
    }
    #root {
      padding-left: 0px;
      margin: 0px;

    }
    .tree-panel li::marker {
      content: "";
    }
    .tree-panel li ul {
      padding-left: 1.5em;
    }
    .node-row {
      padding-top: 5px;
      cursor: pointer;
    }
    .node-row.selected {
      background-color: var(--border);
    }
    .toggle {
      /* margin-right: 5px; */
      cursor: pointer;
    }
    .node-name {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .node-type {
      color: #757575;
      font-size: 0.9em;
      /* margin-left: 5px; */
    }
/* Ensure buttons are styled consistently with the current design language */
.buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  padding: 0.5rem 0; /* Optional: Adds vertical padding inside the buttons container */
}

.buttons button,
#newSdfSelect {
  padding: 0.5rem 1rem;
  font-family: var(--font-mono);
  font-size: 0.9em;
  color: var(--text-main);
  background-color: var(--bg-subtle);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  cursor: pointer;
  transition: background-color 0.2s, border-color 0.2s;
}

#newSdfSelect {
  -webkit-appearance: none;
  -moz-appearance: none;
  padding: 0.5rem 0.6rem;
}
#delete:hover {
  /* TODO */
  background-color: #792329;
  border-color: var(--border-hover);
}

.buttons button:hover:not(:disabled),
#newSdfSelect:hover {
  background-color: var(--bg-hover);
  border-color: var(--border-hover);
}

.buttons button:focus,
#newSdfSelect:focus {
  outline: none;
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-outline);
}

.buttons button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

  </style>

  <fieldset>
    <legend>Tree</legend>
    <div class="tree-panel"></div>
    <div class="buttons">
      <button id="add-child" type="button">Add child</button>
      <select id="newSdfSelect" aria-label="New part primitive"></select>
      <button id="duplicate" type="button">Duplicate</button>
      <button id="delete" type="button">Delete</button>
    </div>
  </fieldset>
`;

/**
 * A custom element for rendering and interacting with a hierarchical figure data structure (tree).
 * This component allows users to visualize and select nodes within a scene graph.
 *
 * @extends HTMLElement
 */
export class FigureTree extends HTMLElement {
  /**
   * @typedef {Object} Config
   * @property {string} nameKey - The key used for node names (default: "name")
   * @property {string} typeKey - The key used for node types (default: "type")
   * @property {string} childrenKey - The key used to access node children (default: "children")
   */

  /**
   * A node in the scene graph. Arbitrary keys are allowed because they are
   * config-driven (see {@link Config}), hence the string index signature.
   * @typedef {{ name?: string, type?: string, children?: Array<TreeNode>, [key: string]: any }} TreeNode
   */

  /**
   * Root of a scene graph. Arbitrary keys are allowed (config-driven), hence
   * the string index signature.
   * @typedef {{ name?: string, type?: string, children?: Array<TreeNode>, [key: string]: any }} SceneGraphData
   */

  /**
   * @type {SceneGraphData|null} Internal reference to the scene graph data.
   */
  #figure;

  /**
   * @type {string|null} ID of the currently selected node.
   */
  #selectedNodeId;

  /**
   * @type {Config|null} Configuration options for parsing the scene graph data.
   */
  #config;

  /** @type {HTMLElement|null} Internal reference to the tree panel container. */
  #treeContainer;
  /** @type {HTMLElement|null} Internal reference to the action buttons container. */
  #buttonsContainer;
  /** @type {HTMLSelectElement|null} Internal reference to the primitive select of the toolbar. */
  #newSdfSelect;

  /**
   * SDF dropdown options (`{label, value}` list) populating `#newSdfSelect`.
   * Backing field of the `sdfOptions` accessor.
   * @type {Array<{label: string, value: number}>|null}
   */
  _sdfOptions = null;

  /**
   * Constructor for the FigureTree component.
   */
  constructor() {
    super();
    this.#figure = null;
    this.#selectedNodeId = null;
    this.#config = null;

    // Attach shadow DOM
    this.attachShadow({ mode: "open" });
    if (!this.shadowRoot) {
      throw new Error("Could not attach ShadowDOM to FigureTree!");
    }

    // Initial HTML structure
    this.shadowRoot.appendChild(template.content.cloneNode(true));

    // Store references
    this.#treeContainer = this.shadowRoot.querySelector(".tree-panel");
    this.#buttonsContainer = this.shadowRoot.querySelector(".buttons");
    this.#newSdfSelect = this.shadowRoot.querySelector("#newSdfSelect");

    // Toolbar actions: dispatch a `tree-action` event, the host mutates data.
    this.shadowRoot.querySelector("#add-child")?.addEventListener(
      "click",
      () => this._dispatchAction("add-child"),
    );
    this.shadowRoot.querySelector("#duplicate")?.addEventListener(
      "click",
      () => this._dispatchAction("duplicate"),
    );
    this.shadowRoot.querySelector("#delete")?.addEventListener(
      "click",
      () => this._dispatchAction("delete"),
    );

    // Event delegation for tree clicks TODO?
    this.#treeContainer?.addEventListener(
      "click",
      this._onTreeClick.bind(this),
    );
  }

  /**
   * Getter/Setter for the scene graph data.
   * When set, the tree will be re-rendered.
   *
   * @type {SceneGraphData|null}
   */
  get figure() {
    return this.#figure;
  }

  set figure(value) {
    this.#figure = value;
    this.#selectedNodeId = null;
    this._renderTree();
  }

  /**
   * Getter/Setter for the configuration options.
   * Sets the keys used for parsing the tree structure.
   *
   * @type {Config|null}
   */
  get config() {
    return this.#config;
  }

  set config(value) {
    this.#config = {
      nameKey: value?.nameKey || "name",
      typeKey: value?.typeKey || "type",
      childrenKey: value?.childrenKey || "children",
    };
  }

  /**
   * SDF dropdown options (`{label, value}` list) populating `#newSdfSelect`.
   * Set by the host application; reassigning rebuilds the dropdown.
   * @param {Array<{label: string, value: number}>|null} options
   */
  set sdfOptions(options) {
    this._sdfOptions = options;
    this._updateSdfSelect();
    // The same mapping drives the node type labels, so re-render when the
    // options change (e.g. they may arrive after the figure is set).
    if (this.#figure) this._renderTree();
  }
  /** @return {Array<{label: string, value: number}>|null} */
  get sdfOptions() {
    return this._sdfOptions;
  }

  /**
   * @brief (Re)build the primitive dropdown from the current `_sdfOptions`.
   */
  _updateSdfSelect() {
    const select = this.#newSdfSelect;
    if (!select) return;
    select.innerHTML = "";
    if (!this._sdfOptions) return;
    for (const option of this._sdfOptions) {
      const opt = document.createElement("option");
      opt.value = String(option.value);
      opt.textContent = option.label;
      select.appendChild(opt);
    }
  }

  /**
   * Selects a node by its name, if found.
   *
   * @param {string} name - Name of the node to select.
   */
  selectNode(name) {
    if (!this.#figure || !this.#config) return;
    const node = this._findNodeByName(this.#figure, name);
    if (node) {
      this.#selectedNodeId = node[this.#config.nameKey];
      this.dispatchEvent(
        new CustomEvent("select", { detail: this.#selectedNodeId }),
      );
      this._syncToolbar();
    }
  }

  /**
   * Selects a node without emitting a `select` event, so a host-controlled
   * re-render does not clobber the selection. Used to restore the selection
   * after the figure data is replaced.
   * @param {string|null} name - Name of the node to select (null deselects).
   */
  setSelected(name) {
    this.#selectedNodeId = name ?? null;
    this._renderTree();
  }

  /**
   * @brief Show the toolbar only when a node is selected, and disable
   * Duplicate/Delete while the root is selected or nothing is selected.
   */
  _syncToolbar() {
    if (!this.#buttonsContainer) return;
    const selected = this.#selectedNodeId !== null;
    this.#buttonsContainer.style.display = selected ? "flex" : "none";
    if (!selected) return;
    const rootName = this.#figure?.[this.#config?.nameKey ?? "name"];
    const isRoot = this.#selectedNodeId === rootName;
    for (const id of ["duplicate", "delete"]) {
      const button = /** @type {HTMLButtonElement|null} */ (this.shadowRoot
        ?.querySelector(`#${id}`));
      if (button) button.disabled = isRoot;
    }
  }

  /**
   * @brief Dispatch a `tree-action` CustomEvent asking the host to perform an
   * authoring action on the currently selected node.
   * @param {"add-child" | "duplicate" | "delete"} action the requested action
   */
  _dispatchAction(action) {
    if (this.#selectedNodeId === null) return;
    const select = this.#newSdfSelect;
    this.dispatchEvent(
      new CustomEvent("tree-action", {
        bubbles: true,
        composed: true,
        detail: {
          action,
          name: this.#selectedNodeId,
          sdf: select ? Number(select.value) : -1,
        },
      }),
    );
  }

  // ----------------------------------------------------------------------
  // Internal rendering
  // ----------------------------------------------------------------------

  /**
   * Renders the entire tree view based on the current figure data.
   * If no figure is provided, displays a "No data" message.
   */
  _renderTree() {
    if (!this.#treeContainer) return;
    if (!this.#figure) {
      this.#treeContainer.innerHTML = '<p style="color:#999">No data</p>';
      return;
    }

    const treeHtml = this._renderTreeNode(this.#figure);
    this.#treeContainer.innerHTML = `<ul id='root'>${treeHtml}</ul>`;

    this._syncToolbar();
  }

  /**
   * Recursively generates HTML for a tree node.
   *
   * @param {TreeNode} node - Node to render.
   * @returns {string} HTML string representing the node.
   */
  _renderTreeNode(node) {
    const config = this.#config;
    if (!config) return "";
    const hasChildren = node[config.childrenKey] &&
      node[config.childrenKey].length > 0;
    const isSelected = node[config.nameKey] === this.#selectedNodeId;

    const rowClass = `node-row${isSelected ? " selected" : ""}`;
    const toggleHtml = hasChildren
      ? `<span class="toggle" data-action="toggle">▼</span>`
      : `<span class="toggle" >-</span>`; // TODO

    const nodeName = node[config.nameKey]; // || "Unnamed";
    const type = this._nodeType(node);
    const nodeType = type ? `<span class="node-type">(${type})</span>` : "";

    let html = `<li data-node-id="${node[config.nameKey]}">
      <div class="${rowClass}" data-action="select">
        ${toggleHtml}
        <span class="node-name">${this._escapeHtml(nodeName)}${nodeType}</span>
      </div>`;

    if (hasChildren) {
      html += `<ul>`;
      for (const child of node[config.childrenKey]) {
        html += this._renderTreeNode(child);
      }
      html += `</ul>`;
    }

    html += `</li>`;
    return html;
  }

  // ----------------------------------------------------------------------
  // Event handlers
  // ----------------------------------------------------------------------

  /**
   * Handles click events within the tree panel.
   *
   * @param {Event} event - The click event.
   */
  _onTreeClick(event) {
    const target = /** @type {HTMLElement} */ (event.target);

    // Find the closest li element with data-node-id
    const li = /** @type {HTMLElement | null} */ (target.closest(
      "li[data-node-id]",
    ));
    if (!li) return;

    const nodeId = li.dataset.nodeId ?? null;

    // Determine action
    const action = target.dataset.action;
    if (action === "toggle") {
      // Collapse/expand: toggle a class on the parent li (or use hidden attribute)
      // We'll simply toggle the display of the child ul
      const childUl = /** @type {HTMLElement | null} */ (li.querySelector(
        ":scope > ul",
      ));
      if (childUl) {
        const isHidden = childUl.style.display === "none";
        childUl.style.display = isHidden ? "" : "none";
        // Update the toggle icon based on expand/collapse state
        const toggle = /** @type {HTMLElement | null} */ (li.querySelector(
          ".toggle",
        ));
        if (toggle) {
          toggle.textContent = isHidden ? "▼" : "▶";
        }
      }
      return;
    }

    // If action is "select" or unspecified, handle node selection
    if (this.#selectedNodeId === nodeId) {
      // deselect
      this.#selectedNodeId = null;
    } else {
      this.#selectedNodeId = nodeId;
    }
    this.dispatchEvent(
      new CustomEvent("select", { detail: this.#selectedNodeId }),
    );
    this._renderTree();
  }

  // ----------------------------------------------------------------------
  // Helper methods
  // ----------------------------------------------------------------------

  /**
   * @brief Resolve the display type of a node from its own data. Prefers an
   * explicit type field (config `typeKey`) but otherwise derives the primitive
   * label from `param.sdf` via the `sdfOptions` mapping, so the label survives
   * any figure update. The id is coerced to a number because the node editor
   * emits the select value as a string.
   * @param {TreeNode} node the node to label
   * @return {string|null} the display type, or null when unknown
   */
  _nodeType(node) {
    const config = this.#config;
    const explicit = config ? node[config.typeKey] : undefined;
    if (typeof explicit === "string" && explicit !== "") return explicit;

    const sdf = node.param?.sdf;
    if (sdf === undefined || sdf === null || sdf === "") return null;
    const value = Number(sdf);
    if (!Number.isFinite(value)) return null;
    return this._sdfOptions?.find((option) => option.value === value)?.label ??
      null;
  }

  /**
   * Recursively searches the tree for a node with the specified name.
   *
   * @param {SceneGraphData} node - Root node to search from.
   * @param {string} name - Name to match.
   * @returns {TreeNode | null} The matching node, or null if not found.
   */
  _findNodeByName(node, name) {
    const config = this.#config;
    if (!config) return null;
    // Check if current node matches the name
    const nameKey = config.nameKey;
    if (node[nameKey] === name) {
      return node;
    }

    const childrenKey = config.childrenKey;
    if (!node[childrenKey] || !Array.isArray(node[childrenKey])) {
      return null;
    }

    // Recursively search children
    for (const child of node[childrenKey]) {
      const result = this._findNodeByName(child, name);
      if (result) {
        return result;
      }
    }

    return null;
  }

  /**
   * Escapes HTML characters in a string to prevent XSS attacks.
   *
   * @param {string} text - Text to escape.
   * @returns {string} HTML-escaped text.
   */
  _escapeHtml(text) {
    return text.replace(/[&<>"'`]/g, (match) => {
      switch (match) {
        case "&":
          return "&amp;";
        case "<":
          return "&lt;";
        case ">":
          return "&gt;";
        case '"':
          return "&quot;";
        case "'":
          return "&#039;";
        case "`":
          return "&#96;";
        default:
          return match;
      }
    });
  }
}

customElements.define("figure-tree", FigureTree);
