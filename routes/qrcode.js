// routes/qrcode.js
'use strict';

const express = require('express');
const router = express.Router();

// validation
const { check, validationResult, param } = require('express-validator');

// libs
const { Op, Sequelize } = require('sequelize');
const { v4: uuidv4 } = require('uuid');
const QRCode = require('qrcode');
const moment = require('moment');
const crypto = require('crypto');

// models & config
const initModels = require('../models/init-models');
const sequelise = require('../config/db/db_sequelise');
const models = initModels(sequelise);
const ROLES = require('../utils/roles');
const CUSTOM_ENUMS = require('../utils/enums');

// cloudinary multer storage (new)
const upload = require('../config/multer-cloudinary'); // <-- uses CloudinaryStorage

// ---------------- ROUTES ----------------

// Market checkin (XHR)
router.post(
  '/marketcheckin',
  [check('checkin_email', 'Your email is not valid').notEmpty().isEmail().normalizeEmail()],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) return res.json({ errors: errors.array(), success: false });

      const checkin_market_id = req.body.checkin_market_id;
      const checkin_email = req.body.checkin_email;
      const checkin_datetime = new Date();

      const data = {
        market_id: checkin_market_id,
        firstname: '',
        surname: '',
        email: checkin_email,
        logdatetime: checkin_datetime,
      };

      await models.MarketSubscription.create(data);
      console.log('add market_subscription DB success');
      return res.json({ success: true, email: checkin_email });
    } catch (err) {
      console.error('marketcheckin error', err);
      return res.status(500).json({ success: false, error: err.message || err });
    }
  }
);

// Checkin GET (template)
router.get(
  '/checkin/:market_id',
  [param('market_id').escape().trim()],
  (req, res) => {
    const boolCheckinForm = process.env.SHOW_CHECKIN_FORM || false;
    const marketID = req.params.market_id;
    const logid = uuidv4();
    const qrid = '';
    const qrurl = req.protocol + '://' + req.get('host') + req.originalUrl;
    const request_host = req.get('host');
    const request_origin = req.headers.referer;
    const request_useragent = req.headers['user-agent'];
    const logdatetime = new Date();

    const data = {
      logid,
      qrid,
      qrurl,
      marketID,
      request_host,
      request_origin,
      request_useragent,
      logdatetime,
    };

    models.FoodprintQrcount.create(data).catch(err => {
      console.error('Market checkin tracking error occured', err);
    });

    return res.render('checkin.ejs', {
      data: marketID,
      showCheckinForm: boolCheckinForm,
      user: req.user,
      page_name: 'checkin',
    });
  }
);

// Scan route (render provenance)
router.get('/scan/:id', [param('id').escape().trim()], async (req, res) => {
  const supplierProduceID = req.params.id;
  let weeklyViewQuery;
  let testProvenance;
  const baseAttributes = [
    'harvest_supplierShortcode',
    'harvest_supplierName',
    'harvest_farmerName',
    'year_established',
    'harvest_description_json',
    'harvest_image_url',
    'harvest_supplierAddress',
    'harvest_produceName',
    'harvest_TimeStamp',
    'harvest_CaptureTime',
    'harvest_Description',
    'harvest_geolocation',
    'supplierproduce',
    'market_Address',
    'market_storageTimeStamp',
    'market_storageCaptureTime',
    'logdatetime',
    'lastmodifieddatetime',
  ];

  if (supplierProduceID.split('_')[0] === CUSTOM_ENUMS.TEST) {
    testProvenance = true;
    weeklyViewQuery = {
      attributes: baseAttributes,
      where: { supplierproduce: supplierProduceID },
      order: [['logdatetime', 'DESC']],
      limit: 1,
    };
  } else {
    testProvenance = false;
    weeklyViewQuery = {
      attributes: baseAttributes,
      where: {
        [Op.and]: [
          { supplierproduce: supplierProduceID },
          {
            logdatetime: {
              [Op.lt]: Sequelize.literal(
                '(date(curdate() - interval weekday(curdate()) day + interval 1 week))'
              ),
            },
          },
          {
            logdatetime: {
              [Op.gt]: Sequelize.literal('(date(curdate() - interval weekday(curdate()) day))'),
            },
          },
        ],
      },
    };
  }

  try {
    const rows = await models.FoodprintWeeklyview.findAll(weeklyViewQuery);

    // Track the QR scan
    const marketID = CUSTOM_ENUMS.OZCF;
    const logid = uuidv4();
    const qrid = supplierProduceID;
    const qrurl = req.protocol + '://' + req.get('host') + req.originalUrl;
    const request_host = req.get('host');
    const request_origin = req.headers.referer;
    const request_useragent = req.headers['user-agent'];
    const logdatetime = new Date();

    const data = {
      logid,
      qrid,
      qrurl,
      marketid: marketID,
      request_host,
      request_origin,
      request_useragent,
      logdatetime,
      qrtype: 'Supplier Produce',
      qrlogid: 'NA',
      user_email: 'FoodPrint',
      location: 'NA',
    };

    models.FoodprintQrcount.create(data).catch(err => {
      console.error('Produce scan tracking error occurred', err);
    });

    return res.render('scanresult', {
      data: rows,
      user: req.user,
      showTracedOnBlockchain: process.env.SHOW_TRACED_ON_BLOCKCHAIN || false,
      testRecord: testProvenance,
      page_name: 'scanresult',
    });
  } catch (err) {
    console.error('Scan route error', err);
    return res.status(500).render('error', { message: 'Server error', user: req.user });
  }
});

// API route - return JSON for a produce scan
router.get('/api/v1/scan/:id', [param('id').escape().trim()], async (req, res) => {
  const supplierProduceID = req.params.id;
  let weeklyViewQuery;
  let testProvenance;
  const baseAttributes = [
    'harvest_supplierShortcode',
    'harvest_supplierName',
    'harvest_farmerName',
    'year_established',
    'harvest_description_json',
    'harvest_image_url',
    'harvest_supplierAddress',
    'harvest_produceName',
    'harvest_TimeStamp',
    'harvest_CaptureTime',
    'harvest_Description',
    'harvest_geolocation',
    'supplierproduce',
    'market_Address',
    'market_storageTimeStamp',
    'market_storageCaptureTime',
    'logdatetime',
    'lastmodifieddatetime',
  ];

  if (supplierProduceID.split('_')[0] === CUSTOM_ENUMS.TEST) {
    testProvenance = true;
    weeklyViewQuery = {
      attributes: baseAttributes,
      where: { supplierproduce: supplierProduceID },
      order: [['logdatetime', 'DESC']],
      limit: 1,
    };
  } else {
    testProvenance = false;
    weeklyViewQuery = {
      attributes: baseAttributes,
      where: {
        [Op.and]: [
          { supplierproduce: supplierProduceID },
          {
            logdatetime: {
              [Op.lt]: Sequelize.literal(
                '(date(curdate() - interval weekday(curdate()) day + interval 1 week))'
              ),
            },
          },
          {
            logdatetime: {
              [Op.gt]: Sequelize.literal('(date(curdate() - interval weekday(curdate()) day))'),
            },
          },
        ],
      },
    };
  }

  try {
    const rows = await models.FoodprintWeeklyview.findAll(weeklyViewQuery);
    let provenance_data = [];

    if (rows && rows.length) provenance_data = rows[0];

    // Track the QR scan in FoodprintQrcount
    const data = {
      logid: uuidv4(),
      qrid: '',
      qrurl: req.protocol + '://' + req.get('host') + req.originalUrl,
      marketid: 'ozcf',
      request_host: req.get('host'),
      request_origin: req.headers.referer,
      request_useragent: req.headers['user-agent'],
      logdatetime: new Date(),
    };
    models.FoodprintQrcount.create(data).catch(err => {
      console.error('API scan tracking error', err);
    });

    provenance_data.user = req.user;
    provenance_data.showTracedOnBlockchain = process.env.SHOW_TRACED_ON_BLOCKCHAIN || false;
    provenance_data.page_name = 'home';
    return res.json(provenance_data);
  } catch (err) {
    console.error('API scan error', err);
    return res.status(500).json({ error: err.message || err });
  }
});

// Render qrcode list (dashboard)
router.get(
  '/qrcode',
  require('connect-ensure-login').ensureLoggedIn({ redirectTo: '/app/auth/login' }),
  async (req, res) => {
    try {
      if (![ROLES.Admin, ROLES.Superuser].includes(req.user.role)) {
        return res.render('error', {
          message: 'You are not authorised to view this resource.',
          title: 'Error',
          user: req.user,
          page_name: 'error',
        });
      }

      const rows = await models.FoodprintQRCode.findAll({
        where: { user_email: req.user.email },
        order: [['pk', 'DESC']],
      });

      const qrcodes = [];
      for (const r of rows) {
        try {
          const qrcode_image = await QRCode.toDataURL(r.qrcode_url);
          qrcodes.push(qrcode_image);
        } catch (e) {
          qrcodes.push(null);
        }
      }

      return res.render('dashboard_qrcode_static', {
        page_title: 'FoodPrint - QR Code Dashboard',
        data: rows,
        user: req.user,
        qrcodes,
        filter_data: '',
        page_name: 'dashboard_qrcode_static',
      });
    } catch (err) {
      console.error('dashboard qrcode error', err);
      req.flash('error', err.message || err);
      return res.render('dashboard_qrcode_static', {
        page_title: 'FoodPrint - QR Code Dashboard',
        data: '',
        user: req.user,
        page_name: 'dashboard_qrcode_static',
      });
    }
  }
);

// Save QR (Cloudinary integrated). Uses upload.array('qrcode_company_logo_uploaded_file', 1)
router.post(
  '/qrcode/save',
  upload.array('qrcode_company_logo_uploaded_file', 1),
  [
    check('qrcode_company_name', 'Your company name is not valid').notEmpty().trim().escape(),
    check('qrcode_company_founded', 'Your founded year is not valid').notEmpty().trim().escape(),
    check('qrcode_contact_email', 'Your contact email is not valid').notEmpty().trim().escape(),
    check('qrcode_website', 'Your website is not valid').notEmpty().trim().escape(),
    check('qrcode_description', 'Your QR Code description is not valid').notEmpty().trim().escape(),
    check('qrcode_product_name', 'Your Product Name is not valid').notEmpty().trim().escape(),
    check('qrcode_product_description', 'Your Product description is not valid').notEmpty().trim().escape(),
  ],
  async (req, res) => {
    try {
      console.log('Files uploaded (cloudinary):', req.files ? req.files.length : 0);
      const result = validationResult(req);
      if (!result.isEmpty()) {
        req.flash('error', result.array());
        return res.render('dashboard_qrcode_static', {
          page_title: 'FoodPrint - QR Code Configuration Dashboard',
          data: '',
          user: req.user,
          page_name: 'dashboard_qrcode_static',
        });
      }

      // detect which DB field to use for logo/url
      const detectImageField = () => {
        const candidates = [
          'qrcode_company_logo_url',
          'qrcode_image_url',
          'qrcode_url',
          'image_url',
          'fileUrl',
          'file_url',
          'qrcode_company_logo',
        ];
        try {
          const attrs = models.FoodprintQRCode && models.FoodprintQRCode.rawAttributes
            ? models.FoodprintQRCode.rawAttributes
            : {};
          for (const c of candidates) {
            if (Object.prototype.hasOwnProperty.call(attrs, c)) return c;
          }
        } catch (e) {
          // fallback
        }
        return 'qrcode_company_logo_url';
      };

      const imageField = detectImageField();

      // Upload file (if provided) to Cloudinary - multer-storage-cloudinary provides req.files[n].path
      let companyLogoUrl = '';
      if (req.files && req.files[0] && req.files[0].path) {
        companyLogoUrl = req.files[0].path; // secure Cloudinary URL
      }

      const host = req.get('host');
      let protocol = 'https';
      if (process.env.NODE_ENV === CUSTOM_ENUMS.DEVELOPMENT) protocol = req.protocol;

      const supplier_product = (req.body.qrcode_company_name + '-' + req.body.qrcode_product_name + '-' + req.body.qrcode_contact_email)
        .split(' ')
        .join('');
      const hashID = crypto.createHash('sha256').update(supplier_product).digest('hex');
      const qrURL = `${protocol}://${host}/app/qrcode/static/${hashID}`;

      const qrid = uuidv4();
      const data = {
        qrcode_logid: qrid,
        qrcode_company_name: req.body.qrcode_company_name,
        qrcode_company_founded: req.body.qrcode_company_founded,
        qrcode_contact_email: req.body.qrcode_contact_email,
        qrcode_website: req.body.qrcode_website,
        qrcode_facebook: req.body.qrcode_facebook,
        qrcode_twitter: req.body.qrcode_twitter,
        qrcode_instagram: req.body.qrcode_instagram,
        qrcode_url: qrURL,
        qrcode_image_url: qrURL,
        qrcode_description: req.body.qrcode_description,
        qrcode_product_name: req.body.qrcode_product_name,
        qrcode_product_description: req.body.qrcode_product_description,
        qrcode_hashid: hashID,
        qrcode_supplier_product: supplier_product,
        user_email: req.user.email,
        qrcode_logdatetime: moment(new Date()).format('YYYY-MM-DD HH:mm:ss'),
      };

      // attach companyLogoUrl into the detected field
      if (companyLogoUrl) data[imageField] = companyLogoUrl;

      await models.FoodprintQRCode.create(data);
      req.flash('success', 'New QR Code Configuration added successfully! QR Code company name = ' + req.body.qrcode_company_name);
      return res.redirect('/app/qrcode');
    } catch (err) {
      console.error('qrcode save error', err);
      req.flash('error', err.message || err);
      return res.redirect('/app/qrcode');
    }
  }
);

// Update QR Code
router.post(
  '/qrcode/update',
  [
    check('qrcode_company_name', 'Your company name is not valid').notEmpty().trim().escape(),
    check('qrcode_company_founded', 'Your founded year is not valid').notEmpty().trim().escape(),
    check('qrcode_contact_email', 'Your contact email is not valid').notEmpty().trim().escape(),
    check('qrcode_website', 'Your website is not valid').notEmpty().trim().escape(),
    check('qrcode_description', 'Your QR Code description is not valid').notEmpty().trim().escape(),
    check('qrcode_product_name', 'Your Product Name is not valid').notEmpty().trim().escape(),
    check('qrcode_product_description', 'Your Product description is not valid').notEmpty().trim().escape(),
  ],
  async (req, res) => {
    try {
      const result = validationResult(req);
      if (!result.isEmpty()) {
        req.flash('error', result.array());
        return res.render('dashboard_qrcode_static', { page_title: 'FoodPrint - QR Code Configuration Dashboard', data: '', page_name: 'dashboard_qrcode_static' });
      }

      const data = {
        qrcode_logid: req.body.qrcode_logid,
        qrcode_company_name: req.body.qrcode_company_name,
        qrcode_company_founded: req.body.qrcode_company_founded,
        qrcode_contact_email: req.body.qrcode_contact_email,
        qrcode_website: req.body.qrcode_website,
        qrcode_facebook: req.body.qrcode_facebook,
        qrcode_twitter: req.body.qrcode_twitter,
        qrcode_instagram: req.body.qrcode_instagram,
        qrcode_description: req.body.qrcode_description,
        qrcode_product_name: req.body.qrcode_product_name,
        qrcode_product_description: req.body.qrcode_product_description,
        user_email: req.user.email,
        qrcode_logdatetime: moment(new Date()).format('YYYY-MM-DD HH:mm:ss'),
      };

      await models.FoodprintQRCode.update(data, { where: { qrcode_logid: req.body.qrcode_logid } });
      req.flash('success', 'Updated QR Code Configuration successfully! QR Code company name = ' + req.body.qrcode_company_name);
      return res.redirect('/app/qrcode');
    } catch (err) {
      console.error('qrcode update error', err);
      req.flash('error', err.message || err);
      return res.redirect('/app/qrcode');
    }
  }
);

// Delete qrcode
router.post('/qrcode/delete', async (req, res) => {
  try {
    if (![ROLES.Admin, ROLES.Superuser].includes(req.user.role)) {
      req.flash('error', 'Not authorized');
      return res.redirect('/app/qrcode');
    }

    await models.FoodprintQRCode.destroy({ where: { qrcode_logid: req.body.qrcode_logid2 } });
    await models.FoodprintQRCodeProductAttributes.destroy({ where: { qrcode_logid: req.body.qrcode_logid2 } });
    req.flash('success', `QR Code deleted successfully! QRCODE ID = ${req.body.qrcode_logid2}`);
    return res.redirect('/app/qrcode');
  } catch (err) {
    console.error('qrcode delete error', err);
    req.flash('error', err.message || err);
    return res.redirect('/app/qrcode');
  }
});

// QR attributes page
router.get('/qrcode/attribute/:qrid', require('connect-ensure-login').ensureLoggedIn({ redirectTo: '/app/auth/login' }), async (req, res) => {
  try {
    if (![ROLES.Admin, ROLES.Superuser].includes(req.user.role)) {
      return res.render('error', { message: 'You are not authorised to view this resource.', title: 'Error', user: req.user, page_name: 'error' });
    }

    const rows = await models.FoodprintQRCodeProductAttributes.findAll({ where: { qrcode_logid: req.params.qrid }, order: [['pk', 'DESC']] });
    const qrcoderows = await models.FoodprintQRCode.findAll({ where: { qrcode_logid: req.params.qrid }, order: [['pk', 'DESC']] });

    return res.render('dashboard_qrcode_attributes', {
      page_title: 'FoodPrint - QR Code Dashboard',
      data: rows,
      qrdata: req.params.qrid,
      user: req.user,
      qrcodedata: qrcoderows,
      filter_data: '',
      page_name: 'dashboard_qrcode_attributes',
    });
  } catch (err) {
    console.error('qrcode attribute error', err);
    req.flash('error', err.message || err);
    return res.render('dashboard_qrcode_attributes', { page_title: 'FoodPrint - QR Code Dashboard', data: '', qrdata: '', qrcodedata: '', filter_data: '', user: req.user, page_name: 'dashboard_qrcode_attributes' });
  }
});

// Add attribute
router.post('/qrcode/attribute/save', [
  check('product_attribute', 'Your attribute is not valid').notEmpty().trim().escape(),
  check('product_attribute_description', 'Description is not valid').notEmpty().trim().escape(),
], async (req, res) => {
  try {
    const result = validationResult(req);
    if (!result.isEmpty()) {
      req.flash('error', result.array());
      return res.render('dashboard_qrcode_attributes', { page_title: 'FoodPrint - QR Code Configuration Dashboard', data: '', page_name: 'dashboard_qrcode_attributes' });
    }

    const data = {
      qrcode_logid: req.body.qrcode_logid,
      attribute_id: uuidv4(),
      product_attribute: req.body.product_attribute,
      product_attribute_description: req.body.product_attribute_description,
      qrcode_hashid: req.body.qrcode_hashid,
    };

    await models.FoodprintQRCodeProductAttributes.create(data);
    req.flash('success', 'New QR Code Attribute added successfully! Attribute = ' + req.body.product_attribute);
    return res.redirect('/app/qrcode/attribute/' + req.body.qrcode_logid);
  } catch (err) {
    console.error('attribute save error', err);
    req.flash('error', err.message || err);
    return res.redirect('/app/qrcode/attribute/' + req.body.qrcode_logid);
  }
});

// Update attribute
router.post('/qrcode/attribute/update', [
  check('product_attribute', 'Your attribute is not valid').notEmpty().trim().escape(),
  check('product_attribute_description', 'Description is not valid').notEmpty().trim().escape(),
], async (req, res) => {
  try {
    const result = validationResult(req);
    if (!result.isEmpty()) {
      req.flash('error', result.array());
      return res.render('dashboard_qrcode_attributes', { page_title: 'FoodPrint - QR Code Configuration Dashboard', data: '', page_name: 'dashboard_qrcode_attributes' });
    }

    const data = {
      qrcode_logid: req.body.qrcode_logid,
      attribute_id: req.body.attribute_id,
      product_attribute: req.body.product_attribute,
      product_attribute_description: req.body.product_attribute_description,
    };

    await models.FoodprintQRCodeProductAttributes.update(data, { where: { attribute_id: req.body.attribute_id } });
    req.flash('success', 'Updated QR Code Attribute successfully! Attribute = ' + req.body.product_attribute);
    return res.redirect('/app/qrcode/attribute/' + req.body.qrcode_logid);
  } catch (err) {
    console.error('attribute update error', err);
    req.flash('error', err.message || err);
    return res.redirect('/app/qrcode/attribute/' + req.body.qrcode_logid);
  }
});

// Delete attribute
router.post('/qrcode/attribute/delete', async (req, res) => {
  try {
    if (![ROLES.Admin, ROLES.Superuser].includes(req.user.role)) {
      req.flash('error', 'Not authorized');
      return res.redirect('/app/qrcode/attribute/' + req.body.qrcode_logid2);
    }
    await models.FoodprintQRCodeProductAttributes.destroy({ where: { attribute_id: req.body.attribute_id2 } });
    req.flash('success', 'QR Code attribute deleted successfully!');
    return res.redirect('/app/qrcode/attribute/' + req.body.qrcode_logid2);
  } catch (err) {
    console.error('attribute delete error', err);
    req.flash('error', err.message || err);
    return res.redirect('/app/qrcode/attribute/' + req.body.qrcode_logid2);
  }
});

// Static product page
router.get('/qrcode/static/:hashID', require('connect-ensure-login').ensureLoggedIn({ redirectTo: '/app/auth/login' }), async (req, res) => {
  try {
    if (![ROLES.Admin, ROLES.Superuser].includes(req.user.role)) {
      return res.render('error', { message: 'You are not authorised to view this resource.', title: 'Error', user: req.user, page_name: 'error' });
    }

    const rows = await models.FoodprintQRCodeProductAttributes.findAll({ where: { qrcode_hashid: req.params.hashID }, order: [['pk', 'DESC']] });
    const qrcoderows = await models.FoodprintQRCode.findAll({ where: { qrcode_hashid: req.params.hashID }, order: [['pk', 'DESC']] });

    const qrcoderow = (qrcoderows && qrcoderows[0]) || {};
    const data = {
      logid: uuidv4(),
      qrid: req.params.hashID,
      qrurl: req.protocol + '://' + req.get('host') + req.originalUrl,
      marketid: 'NA',
      request_host: req.get('host'),
      request_origin: req.headers.referer,
      request_useragent: req.headers['user-agent'],
      logdatetime: new Date(),
      qrtype: 'Static',
      qrlogid: qrcoderow.qrcode_logid || 'NA',
      user_email: qrcoderow.user_email || 'NA',
      location: 'NA',
    };
    models.FoodprintQrcount.create(data).catch(err => console.error('Product Attribute scan error', err));

    return res.render('qrcode_product', {
      page_title: 'FoodPrint - QR Code Product',
      product_data: rows,
      qrdata: req.params.hashID,
      user: req.user,
      qrcode_data: qrcoderows,
      filter_data: '',
      page_name: 'qrcode_product',
    });
  } catch (err) {
    console.error('qrcode static error', err);
    req.flash('error', err.message || err);
    return res.render('qrcode_product', { page_title: 'FoodPrint - QR Code Product', product_data: '', qrdata: '', qrcode_data: '', filter_data: '', user: req.user, page_name: 'qrcode_product' });
  }
});

// Analytics routes
router.get('/qrcode/analytics', require('connect-ensure-login').ensureLoggedIn({ redirectTo: '/app/auth/login' }), async (req, res) => {
  try {
    if ([ROLES.Admin, ROLES.Superuser].includes(req.user.role)) {
      const rows = await models.FoodprintQrcount.findAll({ order: [['pk', 'DESC']] });
      return res.render('dashboard_qrcode_scans', { page_title: 'FoodPrint - QR Code Analytics Dashboard', data: rows, user: req.user, filter_data: '', page_name: 'dashboard_qrcode_scans' });
    } else {
      const rows = await models.FoodprintQrcount.findAll({ where: { user_email: req.user.email }, order: [['pk', 'DESC']] });
      return res.render('dashboard_qrcode_scans', { page_title: 'FoodPrint - QR Code Analytics Dashboard', data: rows, user: req.user, filter_data: '', page_name: 'dashboard_qrcode_scans' });
    }
  } catch (err) {
    console.error('analytics error', err);
    req.flash('error', err.message || err);
    return res.render('dashboard_qrcode_scans', { page_title: 'FoodPrint - QR Code Analytics Dashboard', data: '', user: req.user, filter_data: '', page_name: 'dashboard_qrcode_scans' });
  }
});

router.get('/qrcode/analytics/filter/:qrtype', require('connect-ensure-login').ensureLoggedIn({ redirectTo: '/app/auth/login' }), async (req, res) => {
  try {
    const qrtype = req.params.qrtype;
    if ([ROLES.Admin, ROLES.Superuser].includes(req.user.role)) {
      const rows = await models.FoodprintQrcount.findAll({ where: { qrtype }, order: [['pk', 'DESC']] });
      return res.render('dashboard_qrcode_scans', { page_title: 'FoodPrint - QR Code Analytics Dashboard', data: rows, user: req.user, filter_data: qrtype, page_name: 'dashboard_qrcode_scans' });
    } else {
      const rows = await models.FoodprintQrcount.findAll({ where: { user_email: req.user.email, qrtype }, order: [['pk', 'DESC']] });
      return res.render('dashboard_qrcode_scans', { page_title: 'FoodPrint - QR Code Analytics Dashboard', data: rows, user: req.user, filter_data: qrtype, page_name: 'dashboard_qrcode_scans' });
    }
  } catch (err) {
    console.error('analytics filter error', err);
    req.flash('error', err.message || err);
    return res.render('dashboard_qrcode_scans', { page_title: 'FoodPrint - QR Code Analytics Dashboard', data: '', user: req.user, filter_data: '', page_name: 'dashboard_qrcode_scans' });
  }
});

// Supplierproduce dashboard
router.get('/qrcode/supplierproduce', require('connect-ensure-login').ensureLoggedIn({ redirectTo: '/app/auth/login' }), async (req, res) => {
  try {
    if (![ROLES.Admin, ROLES.Superuser].includes(req.user.role)) {
      return res.render('error', { message: 'You are not authorised to view this resource.', title: 'Error', user: req.user, page_name: 'error' });
    }

    const rows = await models.FoodprintStorage.findAll({ order: [['pk', 'DESC']] });
    const qrcodes = [];
    const supplier_shortcode_list_check1 = [];

    for (const r of rows) {
      if (r.qrcode_url && !supplier_shortcode_list_check1.includes(r.supplierproduce) && r.market_Shortcode) {
        supplier_shortcode_list_check1.push(r.supplierproduce);
        try {
          qrcodes.push(await QRCode.toDataURL(r.qrcode_url));
        } catch (e) {
          qrcodes.push(null);
        }
      } else {
        const host = req.get('host');
        let protocol = 'https';
        if (process.env.NODE_ENV === CUSTOM_ENUMS.DEVELOPMENT) protocol = req.protocol;
        const final_qrcode_url = `${protocol}://${host}/app/scan/${r.supplierproduce}`;
        try {
          qrcodes.push(await QRCode.toDataURL(final_qrcode_url));
        } catch (e) {
          qrcodes.push(null);
        }
        // update storage record (fire-and-forget)
        models.FoodprintStorage.update({ qrcode_url: final_qrcode_url }, { where: { storage_logid: r.storage_logid } }).catch(e => console.error('update storage qrcode_url error', e));
      }
    }

    // harvest aggregation
    const harvest_rows = await models.FoodprintHarvest.findAll({ order: [['pk', 'DESC']] });
    const harvest_data = [];
    const supplier_shortcode_list_check2 = [];

    for (const r of rows) {
      const keyToFind = r.harvest_logid;
      for (const hr of harvest_rows) {
        if (hr.harvest_logid == keyToFind) {
          if (hr.harvest_supplierShortcode && hr.harvest_supplierName && r.qrcode_url) {
            const qrcode_title = hr.harvest_supplierShortcode + ' ' + hr.harvest_produceName;
            const harv_data = {
              qrcode_title,
              harvest_farm_name: hr.harvest_supplierName,
              harvest_produce_name: hr.harvest_produceName,
            };
            if (!supplier_shortcode_list_check2.includes(harv_data.qrcode_title)) {
              supplier_shortcode_list_check2.push(harv_data.qrcode_title);
              harvest_data.push(harv_data);
            }
          }
          break;
        }
      }
    }

    return res.render('dashboard_qrcode_supplier', {
      page_title: 'FoodPrint - QR Code Dashboard',
      data: rows,
      user: req.user,
      qrcodes,
      harvest_data,
      filter_data: '',
      page_name: 'dashboard_qrcode_supplier',
    });
  } catch (err) {
    console.error('qrcode supplierproduce error', err);
    req.flash('error', err.message || err);
    return res.render('dashboard_qrcode_supplier', { page_title: 'FoodPrint - QR Code Dashboard', data: '', user: req.user, page_name: 'dashboard_qrcode_supplier' });
  }
});

module.exports = router;
