'use strict';

const $ = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const icon = name => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;

function element(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

const UI = (() => {
  function button(label,fn,cls='soft') {
    const b=element('button',cls,label);
    b.type='button';
    b.onclick=fn;
    return b;
  }
  function field(title,control) {
    const label=element('label','group-field');
    label.append(element('span','',title),control);
    return label;
  }
  function input(id,type,value='',limit=32) {
    const control=element('input');
    control.id=id;
    control.type=type;
    control.value=value;
    control.maxLength=limit;
    control.autocomplete='off';
    return control;
  }
  function pair(...items) {
    const line=element('div','paired');
    line.append(...items);
    return line;
  }
  function hint(text) {return element('p','hint',text);}
  return {button,field,input,pair,hint};
})();
