// Field spec: { required, max, oneOf, email, multiline, label }

const EMAIL = /^[^\s@,;:<>()[\]"\\]+@(?:[a-z0-9-]+\.)+[a-z0-9-]{2,}$/i;

function clean(value, multiline) {
  return multiline
    ? value.replace(/\r\n?/g, '\n').replace(/[\0-\x09\x0b-\x1f\x7f]/g, ' ').trim()
    : value.replace(/[\0-\x1f\x7f\u2028\u2029]+/g, ' ').trim(); // no CR/LF: these can end up in mail headers
}

function check(raw, spec) {
  if (raw !== undefined && raw !== null && typeof raw !== 'string') return { error: `${spec.label} must be text.` };
  const value = clean(raw ?? '', spec.multiline);
  if (!value) return spec.required ? { error: `${spec.label} is required.` } : { value };
  if (spec.oneOf && !spec.oneOf.includes(value)) return { error: `${spec.label}: please choose one of the listed options.` };
  if (spec.max && value.length > spec.max) return { error: `${spec.label} must be ${spec.max} characters or fewer.` };
  if (spec.email && !EMAIL.test(value)) return { error: 'Please enter a valid email address.' };
  return { value };
}

/** Returns { values, errors }; errors is null when everything is valid. */
function validate(body, specs) {
  const values = {};
  const errors = {};
  for (const [name, spec] of Object.entries(specs)) {
    const { value, error } = check(body[name], spec);
    if (error) errors[name] = error;
    else values[name] = value;
  }
  return { values, errors: Object.keys(errors).length ? errors : null };
}

const commonFields = {
  name: { label: 'Name', required: true, max: 100 },
  email: { label: 'Email', required: true, max: 254, email: true },
  company: { label: 'Company', max: 150 },
  phone: { label: 'Phone', max: 40 },
};

module.exports = { validate, commonFields };
