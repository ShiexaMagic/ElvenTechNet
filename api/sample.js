const { createFormHandler } = require('./_lib/form-handler');
const { commonFields } = require('./_lib/validate');

const SAMPLE_TYPES = ['fireguard-basic', 'fireguard-flexible', 'fireguard-advanced', 'custom-application'];
const APPLICATIONS = ['construction', 'automotive', 'aerospace', 'battery-storage', 'industrial', 'research', 'other'];

module.exports = createFormHandler({
  name: 'sample',
  fields: {
    ...commonFields,
    sample_type: { label: 'Sample type', required: true, oneOf: SAMPLE_TYPES },
    application: { label: 'Application', required: true, oneOf: APPLICATIONS },
    address: { label: 'Shipping address', required: true, max: 500, multiline: true },
    message: { label: 'Message', max: 5000, multiline: true },
  },
  templateId: () => process.env.EMAILJS_SAMPLE_TEMPLATE || 'template_sample_request',
  params: (values) => ({
    from_name: values.name,
    company: values.company,
    reply_to: values.email,
    phone: values.phone,
    sample_type: values.sample_type,
    application: values.application,
    shipping_address: values.address,
    message: values.message,
    to_name: 'Elven Team',
    to_email: 'info@elventech.net',
  }),
});
