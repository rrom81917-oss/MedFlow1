// shared/ui/VoiceField.jsx
// Extracted verbatim from App.jsx (refactor Phase 3).

import React from 'react';
import { VoiceMicButton } from './VoiceMicButton';

// Drop-in replacement for <input> / <VoiceField as="textarea">: same props, mic button added
export function VoiceField({ as = 'input', value, onChange, className = '', defaultValue, ...rest }) {
  const Tag = as;
  const valueRef = React.useRef(value);
  valueRef.current = value;
  const elRef = React.useRef(null);
  const uncontrolled = value === undefined;

  const handleVoice = (t) => {
    if (uncontrolled) {
      const el = elRef.current;
      if (!el) return;
      const cur = el.value || '';
      const next = cur ? `${cur} ${t}` : t;
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set;
      setter.call(el, next);
      el.dispatchEvent(new Event('input', { bubbles: true })); // onChange handlers chalse
      if (rest.onBlur) rest.onBlur({ target: el });            // onBlur-save (billing note) pan chalse
    } else {
      const cur = valueRef.current || '';
      onChange({ target: { value: cur ? `${cur} ${t}` : t } });
    }
  };

  return (
    <div className="relative flex-1 min-w-0 w-full">
      {uncontrolled
        ? <Tag {...rest} ref={elRef} defaultValue={defaultValue} onChange={onChange} className={`${className} w-full pr-9`} />
        : <Tag {...rest} value={value} onChange={onChange} className={`${className} w-full pr-9`} />}
      <VoiceMicButton onText={handleVoice} />
    </div>
  );
}
