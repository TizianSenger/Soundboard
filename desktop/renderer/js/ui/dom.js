// dom.js - A tiny helper to build DOM without innerHTML for anything a user typed.
//
//   h('button', { class: 'btn', onclick: save, dataset: { slot: 3 } }, icon('save'), 'Speichern')
//
// Props: "class", "style" (object or string), "dataset" (object), "on<event>" (listener), booleans as attributes,
// anything else as property if the element has it, else as attribute. Children: nodes, strings, arrays, null/false.

export function h(tag, props = {}, ...children) {
    const element = document.createElement(tag);
    for (const [name, value] of Object.entries(props ?? {})) setProp(element, name, value);
    append(element, children);
    return element;
}

function setProp(element, name, value) {
    if (value === undefined || value === null || value === false) return;
    if (name === 'class') element.className = Array.isArray(value) ? value.filter(Boolean).join(' ') : value;
    else if (name === 'style' && typeof value === 'object') {
        for (const [key, style] of Object.entries(value)) element.style.setProperty(key, String(style));
    } else if (name === 'dataset') Object.assign(element.dataset, value);
    else if (name.startsWith('on') && typeof value === 'function') element.addEventListener(name.slice(2), value);
    // A boolean property (draggable, disabled, checked ...) as property: draggable="" would mean "not draggable".
    else if (typeof value === 'boolean' && typeof element[name] === 'boolean') element[name] = value;
    else if (value === true) element.setAttribute(name, '');
    else if (name in element && name !== 'list' && name !== 'form') element[name] = value;
    else element.setAttribute(name, String(value));
}

export function append(parent, children) {
    for (const child of children.flat(Infinity)) {
        if (child === null || child === undefined || child === false) continue;
        parent.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return parent;
}

/** Replaces all children. */
export function replaceChildren(parent, ...children) {
    parent.replaceChildren();
    return append(parent, children);
}

/** An element from a constant SVG/HTML string of this app - never for user text. */
export function fromTrustedHtml(html) {
    const template = document.createElement('template');
    template.innerHTML = html.trim();
    return template.content.firstElementChild;
}

/** Keeps a popup inside the window: the position for an element of that size near (x, y). */
export function fitInWindow(x, y, width, height, margin = 8) {
    return {
        left: Math.max(margin, Math.min(x, window.innerWidth - width - margin)),
        top: Math.max(margin, Math.min(y, window.innerHeight - height - margin))
    };
}

/** A web link dragged from the browser, or null. */
export function linkOf(dataTransfer) {
    const link = (dataTransfer?.getData('text/uri-list') || '').split('\n').map((line) => line.trim()).find((line) => /^https?:\/\//.test(line));
    return link ?? null;
}
