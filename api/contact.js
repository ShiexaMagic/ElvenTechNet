const { createFormHandler } = require('./_lib/form-handler');
const { commonFields } = require('./_lib/validate');

module.exports = createFormHandler({
  name: 'contact',
  fields: {
    ...commonFields,
    interest: { label: 'Interest', oneOf: ['construction', 'transportation', 'custom', 'samples', 'other'] },
    message: { label: 'Message', required: true, max: 5000, multiline: true },
  },
  templateId: () => process.env.EMAILJS_CONTACT_TEMPLATE || 'template_contact_form',
  params: (values) => ({
    from_name: values.name,
    from_email: 'website@elventech.net',
    company: values.company,
    reply_to: values.email,
    phone: values.phone,
    interest: values.interest,
    message: values.message,
    to_name: 'Elven Team',
    to_email: 'info@elventech.net',
  }),
});
