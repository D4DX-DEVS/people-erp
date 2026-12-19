const authService = require('../services/authService');
const { User, Location, UserFranchise, Beneficiary } = require('../models');
const ResponseHelper = require('../utils/responseHelper');
const staticOTPConfig = require('../config/staticOTP');
const whatsappOTPService = require('../utils/whatsappOtpService');
const LoginLogService = require('../services/loginLogService');

// Auto-generated signup names ("Beneficiary 5555", "Test Beneficiary") are placeholders,
// not real names. Keep in sync with the same check in
// erp/src/pages/BeneficiaryProfileCompletion.tsx
const PLACEHOLDER_NAME_PATTERN = /^(test\s+)?beneficiary\s*\d*$/i;

class BeneficiaryAuthController {
  /**
   * Send OTP for beneficiary login/registration
   * POST /api/beneficiary/auth/send-otp
   */
  async sendOTP(req, res) {
    try {
      const { phone } = req.body;

      // Validate input
      if (!phone) {
        return ResponseHelper.error(res, 'Phone number is required', 400);
      }

      // Validate phone number format (10-digit Indian mobile number)
      const phoneRegex = /^[6-9]\d{9}$/;
      if (!phoneRegex.test(phone)) {
        return ResponseHelper.error(res, 'Invalid phone number format', 400);
      }

      // Check for test beneficiary account
      const isTestAccount = phone === '9999999999';

      // Check if user exists, if not create a beneficiary account.
      // isDeleted: $ne true ensures soft-deleted accounts are not reused.
      let user = await User.findOne({ phone, isActive: true, isDeleted: { $ne: true } });
      
      if (!user) {
        // Create new beneficiary user
        user = new User({
          phone,
          role: 'beneficiary',
          name: isTestAccount ? 'Test Beneficiary' : `Beneficiary ${phone.slice(-4)}`, // Temporary name
          isVerified: isTestAccount ? true : false, // Test account is pre-verified
          isActive: true
        });
        await user.save();

        // Create UserFranchise membership for this franchise
        if (req.franchiseId) {
          try {
            const existingMembership = await UserFranchise.findOne({ user: user._id, franchise: req.franchiseId });
            if (!existingMembership) {
              await new UserFranchise({
                user: user._id,
                franchise: req.franchiseId,
                role: 'beneficiary',
                isActive: true
              }).save();
            }
          } catch (ufErr) {
            console.error('⚠️  UserFranchise creation failed for beneficiary:', ufErr.message);
          }
        }
      }

      // PRODUCTION SAFEGUARD: Prevent static OTP in production (except test account)
      if (!isTestAccount && staticOTPConfig.NODE_ENV === 'production' && staticOTPConfig.USE_STATIC_OTP) {
        throw new Error('SECURITY ERROR: Static OTP is not allowed in production mode. Please use real OTP service (WhatsApp or SMS).');
      }

      // Generate OTP based on configuration or test account
      const otp = isTestAccount 
        ? '123456' // Fixed OTP for test account (allowed in all environments)
        : (staticOTPConfig.USE_STATIC_OTP && staticOTPConfig.isStaticOTPAllowed())
          ? staticOTPConfig.STATIC_OTP 
          : whatsappOTPService.generateOTP(6);
      
      // Send OTP based on configuration
      let sendResult = { success: true, messageId: 'dev-test-message-id' };
      
      if (isTestAccount) {
        // Test account mode - no external service (allowed in all environments for testing)
        console.log(`🧪 TEST ACCOUNT MODE: OTP for ${phone} is: ${otp}`);
        sendResult = { success: true, messageId: 'test-account-mode' };
      } else if (staticOTPConfig.USE_STATIC_OTP && staticOTPConfig.isStaticOTPAllowed()) {
        // Static OTP mode for testing (development only, no external service)
        console.log(`🔑 STATIC OTP MODE (DEV): OTP for ${phone} is: ${otp}`);
        sendResult = { success: true, messageId: 'static-otp-mode' };
      } else if (staticOTPConfig.USE_WHATSAPP_OTP && staticOTPConfig.WHATSAPP_ENABLED) {
        // WhatsApp OTP service
        console.log(`📱 Sending OTP via WhatsApp to ${phone}...`);
        sendResult = await whatsappOTPService.sendOTP(phone, otp, {
          name: user.name || 'Beneficiary',
          purpose: 'beneficiary-login',
          priority: 1
        });
        
        if (!sendResult.success) {
          console.error('❌ WhatsApp OTP failed:', sendResult.error);
          throw new Error(`Failed to send OTP via WhatsApp: ${sendResult.error}`);
        }
        
        console.log(`✅ WhatsApp OTP sent - MessageID: ${sendResult.messageId}`);
      } else {
        // Development mode - no service enabled
        console.log(`⚠️  No OTP service enabled. OTP: ${otp}`);
        sendResult = { success: true, messageId: 'no-service-mode' };
      }
      
      // Set OTP in user model
      user.otp = {
        code: otp,
        expiresAt: new Date(Date.now() + staticOTPConfig.OTP_EXPIRY_MINUTES * 60 * 1000),
        attempts: (user.otp?.attempts || 0) + 1,
        lastSentAt: new Date(),
        purpose: 'beneficiary-login',
        verified: false
      };
      await user.save();

      const response = {
        message: isTestAccount
          ? 'Test account - OTP is always 123456'
          : staticOTPConfig.USE_WHATSAPP_OTP 
            ? 'OTP sent successfully to your WhatsApp number' 
            : 'OTP sent successfully',
        phone: phone,
        expiresIn: staticOTPConfig.OTP_EXPIRY_MINUTES,
        messageId: sendResult.messageId,
        deliveryMethod: isTestAccount
          ? 'test'
          : (staticOTPConfig.USE_STATIC_OTP && staticOTPConfig.isStaticOTPAllowed())
            ? 'static' 
            : staticOTPConfig.USE_WHATSAPP_OTP 
              ? 'whatsapp' 
              : 'development'
      };

      // Include OTP in response for test account or development modes only
      if (isTestAccount) {
        response.staticOTP = otp;
        response.note = 'Test account for Play Store testing - OTP is always 123456';
      } else if (staticOTPConfig.USE_STATIC_OTP && staticOTPConfig.isStaticOTPAllowed()) {
        response.staticOTP = otp;
        response.note = 'Static OTP enabled for testing (development mode only)';
      } else if (!staticOTPConfig.USE_WHATSAPP_OTP && !staticOTPConfig.SMS_ENABLED && staticOTPConfig.NODE_ENV === 'development') {
        // Development mode - include OTP in response (only if no service enabled)
        response.developmentOTP = otp;
        response.note = 'Development mode - OTP included in response';
      }

      // Log successful OTP request to login logs
      await LoginLogService.logLoginEvent({
        userId: user._id,
        userType: 'beneficiary',
        action: 'otp_requested',
        status: 'success',
        phone,
        req,
        otpDetails: {
          requestedAt: new Date(),
          purpose: 'beneficiary-login',
          channel: isTestAccount ? 'test' : (staticOTPConfig.USE_STATIC_OTP && staticOTPConfig.isStaticOTPAllowed()) ? 'static' : staticOTPConfig.USE_WHATSAPP_OTP ? 'whatsapp' : 'development'
        }
      });

      return ResponseHelper.success(res, response, 'OTP sent successfully');

    } catch (error) {
      console.error('❌ Beneficiary Send OTP Error:', error);

      // Log failed OTP request
      await LoginLogService.logLoginEvent({
        userId: null,
        userType: 'beneficiary',
        action: 'otp_requested',
        status: 'failed',
        phone: req.body.phone || 'unknown',
        req,
        failureReason: 'server_error',
        metadata: { error: error.message }
      });

      return ResponseHelper.error(res, error.message, 500);
    }
  }

  /**
   * Verify OTP and login beneficiary
   * POST /api/beneficiary/auth/verify-otp
   */
  async verifyOTP(req, res) {
    try {
      const { phone, otp } = req.body;

      // Validate input
      if (!phone || !otp) {
        return ResponseHelper.error(res, 'Phone number and OTP are required', 400);
      }

      // Check for test beneficiary account
      const isTestAccount = phone === '9999999999';

      // Find user — exclude soft-deleted accounts
      const user = await User.findOne({ phone, isActive: true, isDeleted: { $ne: true } });
      if (!user) {
        // Log failed login - user not found
        await LoginLogService.logLoginEvent({
          userId: null,
          userType: 'beneficiary',
          action: 'login_failed',
          status: 'failed',
          phone,
          req,
          failureReason: 'user_not_found'
        });
        return ResponseHelper.error(res, 'User not found', 404);
      }

      // Verify OTP - special handling for test account
      let otpVerification;
      if (isTestAccount) {
        // Test account: only accept OTP 123456
        if (otp === '123456') {
          otpVerification = { success: true, message: 'Test account OTP verified' };
          // Mark OTP as verified for test account
          if (user.otp) {
            user.otp.verified = true;
          }
        } else {
          // Log failed test account login
          await LoginLogService.logLoginEvent({
            userId: user._id,
            userType: 'beneficiary',
            action: 'login_failed',
            status: 'failed',
            phone,
            req,
            failureReason: 'invalid_otp'
          });
          return ResponseHelper.error(res, 'Invalid OTP. Test account OTP is always 123456', 400);
        }
      } else {
        // Regular account: use standard OTP verification
        otpVerification = user.verifyOTP(otp, 'beneficiary-login');
        if (!otpVerification.success) {
          // Log failed OTP verification
          await LoginLogService.logLoginEvent({
            userId: user._id,
            userType: 'beneficiary',
            action: 'login_failed',
            status: 'failed',
            phone,
            req,
            failureReason: otpVerification.message.includes('expired') ? 'expired_otp' : 'invalid_otp',
            metadata: { message: otpVerification.message }
          });
          return ResponseHelper.error(res, otpVerification.message, 400);
        }
      }

      // Generate JWT token
      console.log('🔑 Generating token for beneficiary:');
      console.log('- User ID:', user._id);
      console.log('- User role:', user.role);
      console.log('- User phone:', user.phone);
      
      const token = authService.generateToken(user);
      console.log('- Token generated (first 50 chars):', token.substring(0, 50) + '...');

      // Update last login and clear OTP
      user.lastLogin = new Date();
      user.clearOTP();
      await user.save();

      // Return user data and token
      const userData = {
        id: user._id,
        name: user.name,
        phone: user.phone,
        role: user.role,
        isVerified: user.isVerified,
        profile: user.profile
      };

      console.log('✅ Beneficiary login successful');
      console.log('- Returning user data:', userData);

      // Log successful login to login logs
      await LoginLogService.logLoginEvent({
        userId: user._id,
        userType: 'beneficiary',
        action: 'login_success',
        status: 'success',
        phone,
        req,
        otpDetails: { verifiedAt: new Date(), purpose: 'beneficiary-login' }
      });

      return ResponseHelper.success(res, {
        user: userData,
        token,
        message: 'Login successful'
      }, 'Login successful');

    } catch (error) {
      console.error('❌ Beneficiary Verify OTP Error:', error);

      // Determine failure reason
      let failureReason = 'server_error';
      if (error.message.includes('Invalid OTP') || error.message.includes('invalid')) failureReason = 'invalid_otp';
      else if (error.message.includes('expired')) failureReason = 'expired_otp';
      else if (error.message.includes('not found')) failureReason = 'user_not_found';
      else if (error.message.includes('inactive')) failureReason = 'user_inactive';

      // Log failed login to login logs
      await LoginLogService.logLoginEvent({
        userId: null,
        userType: 'beneficiary',
        action: 'login_failed',
        status: 'failed',
        phone: req.body.phone || 'unknown',
        req,
        failureReason,
        metadata: { error: error.message }
      });

      return ResponseHelper.error(res, error.message, 500);
    }
  }

  /**
   * Update beneficiary profile
   * PUT /api/beneficiary/auth/profile
   */
  async updateProfile(req, res) {
    try {
      const userId = req.user._id;
      const { name, profile, email } = req.body;

      // The signup flow assigns a placeholder name ("Beneficiary 5555"). The profile
      // cannot be saved until that is replaced with a real name, since saving also
      // marks the account as verified.
      const effectiveName = (typeof name === 'string' ? name : req.user.name || '').trim();
      if (!effectiveName || PLACEHOLDER_NAME_PATTERN.test(effectiveName)) {
        return ResponseHelper.error(res, 'Please enter your full name to complete your profile', 400);
      }

      // Build update object
      const updateData = {
        updatedBy: userId,
        isVerified: true // Mark as verified after profile completion
      };

      // Update name if provided
      if (name) {
        updateData.name = name.trim();
      }

      const unsetData = {};

      // Email is optional: a value must look like an email, '' clears it
      if (email !== undefined) {
        const cleanEmail = String(email || '').trim().toLowerCase();
        if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
          return ResponseHelper.error(res, 'Please enter a valid email address', 400);
        }
        if (cleanEmail) updateData.email = cleanEmail;
        else unsetData.email = '';
      }

      // Update profile fields if provided
      if (profile) {
        if (profile.dateOfBirth) {
          const dob = new Date(profile.dateOfBirth);
          const oldest = new Date();
          oldest.setFullYear(oldest.getFullYear() - 120);
          if (Number.isNaN(dob.getTime()) || dob > new Date() || dob < oldest) {
            return ResponseHelper.error(res, 'Please enter a valid date of birth', 400);
          }
          updateData['profile.dateOfBirth'] = dob;
        }
        if (profile.gender) {
          // Beneficiaries pick Male or Female only
          if (!['male', 'female'].includes(profile.gender)) {
            return ResponseHelper.error(res, 'Please select Male or Female', 400);
          }
          updateData['profile.gender'] = profile.gender;
        }
        // Profile photo (avatar). Allow setting a new URL or clearing it ('').
        if (profile.avatar !== undefined) {
          updateData['profile.avatar'] = profile.avatar;
        }
        // Set only the address / contact parts sent, so a partial update
        // (e.g. street + pincode) keeps the rest (state defaults to Kerala).
        if (profile.address && typeof profile.address === 'object') {
          ['street', 'area', 'district', 'state', 'pincode'].forEach((key) => {
            if (profile.address[key] !== undefined) {
              updateData[`profile.address.${key}`] = String(profile.address[key] || '').trim();
            }
          });
        }
        if (profile.emergencyContact && typeof profile.emergencyContact === 'object') {
          ['name', 'phone', 'relation'].forEach((key) => {
            if (profile.emergencyContact[key] !== undefined) {
              updateData[`profile.emergencyContact.${key}`] = String(profile.emergencyContact[key] || '').trim();
            }
          });
        }
        // Update location references
        if (profile.location) {
          if (profile.location.district) {
            updateData['profile.location.district'] = profile.location.district;
          }
          if (profile.location.area) {
            updateData['profile.location.area'] = profile.location.area;
          }
          if (profile.location.unit) {
            updateData['profile.location.unit'] = profile.location.unit;
          }
        }
      }

      const user = await User.findByIdAndUpdate(
        userId,
        { $set: updateData, ...(Object.keys(unsetData).length > 0 && { $unset: unsetData }) },
        { new: true, runValidators: true }
      )
        .select('-password -otp')
        .populate('profile.location.district', 'name code type')
        .populate('profile.location.area', 'name code type')
        .populate('profile.location.unit', 'name code type');

      if (!user) {
        return ResponseHelper.error(res, 'User not found', 404);
      }

      return ResponseHelper.success(res, { user }, 'Profile updated successfully');

    } catch (error) {
      console.error('❌ Update Beneficiary Profile Error:', error);
      return ResponseHelper.error(res, error.message, 400);
    }
  }

  /**
   * Get beneficiary profile
   * GET /api/beneficiary/auth/profile
   */
  async getProfile(req, res) {
    try {
      const user = await User.findById(req.user._id)
        .select('-password -otp')
        .populate('profile.location.district', 'name code type')
        .populate('profile.location.area', 'name code type')
        .populate('profile.location.unit', 'name code type');

      if (!user) {
        return ResponseHelper.error(res, 'User not found', 404);
      }

      return ResponseHelper.success(res, { user }, 'Profile retrieved successfully');

    } catch (error) {
      console.error('❌ Get Beneficiary Profile Error:', error);
      return ResponseHelper.error(res, 'Failed to retrieve profile', 500);
    }
  }

  /**
   * Get the beneficiary's coordinators (unit / area / district admins).
   * GET /api/beneficiary/auth/coordinators
   *
   * Resolves the admins responsible for the beneficiary's own location so the
   * beneficiary can contact (and directly call) the person handling their area.
   */
  async getCoordinators(req, res) {
    try {
      const user = await User.findById(req.user._id)
        .select('profile.location')
        .populate('profile.location.district', 'name')
        .populate('profile.location.area', 'name')
        .populate('profile.location.unit', 'name');

      if (!user) {
        return ResponseHelper.error(res, 'User not found', 404);
      }

      const loc = user.profile?.location || {};
      const idOf = (l) => (l && l._id ? l._id : l);
      const nameOf = (l) => (l && l.name ? l.name : '');

      // role → { adminScope field, location id, location name } for each tier
      const tiers = [
        { role: 'unit_admin', label: 'Unit Admin', field: 'adminScope.unit', locId: idOf(loc.unit), locName: nameOf(loc.unit) },
        { role: 'area_admin', label: 'Area Admin', field: 'adminScope.area', locId: idOf(loc.area), locName: nameOf(loc.area) },
        { role: 'district_admin', label: 'District Admin', field: 'adminScope.district', locId: idOf(loc.district), locName: nameOf(loc.district) },
      ];

      const query = { isActive: true };
      if (req.franchiseId) query.franchise = req.franchiseId;

      const coordinators = [];
      for (const tier of tiers) {
        if (!tier.locId) continue;

        const membership = await UserFranchise.findOne({
          ...query,
          role: tier.role,
          $or: [
            { [tier.field]: tier.locId },
            { 'adminScope.regions': tier.locId },
          ],
        }).populate('user', 'name phone isActive');

        const admin = membership?.user;
        if (!admin || admin.isActive === false) continue;

        coordinators.push({
          role: tier.role,
          roleLabel: tier.label,
          name: admin.name || '',
          phone: admin.phone || '',
          location: tier.locName,
        });
      }

      return ResponseHelper.success(
        res,
        { coordinators },
        'Coordinators retrieved successfully'
      );
    } catch (error) {
      console.error('❌ Get Beneficiary Coordinators Error:', error);
      return ResponseHelper.error(res, 'Failed to retrieve coordinators', 500);
    }
  }

  /**
   * Resend OTP
   * POST /api/beneficiary/auth/resend-otp
   */
  async resendOTP(req, res) {
    try {
      const { phone } = req.body;

      if (!phone) {
        return ResponseHelper.error(res, 'Phone number is required', 400);
      }

      // Check for test beneficiary account
      const isTestAccount = phone === '9999999999';

      const user = await User.findOne({ phone, isActive: true, isDeleted: { $ne: true } });
      if (!user) {
        return ResponseHelper.error(res, 'User not found', 404);
      }


      // PRODUCTION SAFEGUARD: Prevent static OTP in production (except test account)
      if (!isTestAccount && staticOTPConfig.NODE_ENV === 'production' && staticOTPConfig.USE_STATIC_OTP) {
        throw new Error('SECURITY ERROR: Static OTP is not allowed in production mode. Please use real OTP service (WhatsApp or SMS).');
      }

      // Generate OTP based on configuration or test account
      const otp = isTestAccount
        ? '123456' // Fixed OTP for test account (allowed in all environments)
        : (staticOTPConfig.USE_STATIC_OTP && staticOTPConfig.isStaticOTPAllowed())
          ? staticOTPConfig.STATIC_OTP 
          : user.generateOTP('beneficiary-login');
      
      // Set OTP in user model
      user.otp = {
        code: otp,
        expiresAt: new Date(Date.now() + staticOTPConfig.OTP_EXPIRY_MINUTES * 60 * 1000),
        attempts: (user.otp?.attempts || 0) + 1,
        lastSentAt: new Date(),
        purpose: 'beneficiary-login',
        verified: false
      };
      await user.save();

      // Log OTP generation mode
      if (isTestAccount) {
        console.log(`🧪 TEST ACCOUNT MODE: Resent OTP for ${phone} is: ${otp}`);
      } else if (staticOTPConfig.USE_STATIC_OTP && staticOTPConfig.isStaticOTPAllowed()) {
        console.log(`🔑 STATIC OTP MODE (DEV): Resent OTP for ${phone} is: ${otp}`);
      }
      const smsResult = { success: true, messageId: isTestAccount ? 'test-account-mode' : 'static-otp-mode' };

      const response = {
        message: isTestAccount ? 'Test account - OTP is always 123456' : 'OTP resent successfully',
        expiresIn: staticOTPConfig.OTP_EXPIRY_MINUTES
      };

      // Include OTP in response for test account or static mode (development only)
      if (isTestAccount) {
        response.staticOTP = otp;
        response.note = 'Test account for Play Store testing - OTP is always 123456';
      } else if (staticOTPConfig.USE_STATIC_OTP && staticOTPConfig.isStaticOTPAllowed()) {
        response.staticOTP = otp;
        response.note = 'Static OTP enabled for testing (development mode only)';
      }

      // Log OTP resend to login logs
      await LoginLogService.logLoginEvent({
        userId: user._id,
        userType: 'beneficiary',
        action: 'otp_resent',
        status: 'success',
        phone,
        req,
        otpDetails: {
          requestedAt: new Date(),
          purpose: 'beneficiary-login',
          channel: isTestAccount ? 'test' : 'static'
        }
      });

      return ResponseHelper.success(res, response, 'OTP resent successfully');

    } catch (error) {
      console.error('❌ Resend OTP Error:', error);

      // Log failed OTP resend
      await LoginLogService.logLoginEvent({
        userId: null,
        userType: 'beneficiary',
        action: 'otp_resent',
        status: 'failed',
        phone: req.body.phone || 'unknown',
        req,
        failureReason: 'server_error',
        metadata: { error: error.message }
      });

      return ResponseHelper.error(res, error.message, 500);
    }
  }

  /**
   * Delete beneficiary account (self-service soft delete)
   * Data is retained permanently in DB for NGO reporting and analysis.
   * The User phone is mangled to free the number for fresh re-registration.
   * DELETE /api/beneficiary/auth/account
   */
  async deleteAccount(req, res) {
    try {
      const userId = req.user._id;
      const phone = req.user.phone;

      // Soft-delete the Beneficiary profile record.
      // All linked Application documents remain intact and queryable for reports.
      await Beneficiary.findOneAndUpdate(
        { phone, franchise: req.franchiseId, isDeleted: { $ne: true } },
        {
          $set: {
            isDeleted: true,
            deletedAt: new Date(),
            deletedByUser: true,
            status: 'inactive'
          }
        }
      );

      // Mangle the User's phone number to free it for re-registration.
      // The original phone is stored in `originalPhone` for traceability.
      const mangledPhone = `DELETED_${Date.now()}_${phone}`;
      await User.findByIdAndUpdate(userId, {
        $set: {
          phone: mangledPhone,
          originalPhone: phone,
          isActive: false,
          isDeleted: true,
          deletedAt: new Date()
        }
      });

      // Log the deletion event
      await LoginLogService.logLoginEvent({
        userId,
        userType: 'beneficiary',
        action: 'logout',
        status: 'success',
        phone,
        req,
        metadata: { event: 'account_deleted', reason: 'user_self_deleted' }
      });

      console.log(`✅ Beneficiary account soft-deleted: phone=${phone}, userId=${userId}`);

      return ResponseHelper.success(res, {}, 'Account deleted successfully');

    } catch (error) {
      console.error('❌ Delete Beneficiary Account Error:', error);
      return ResponseHelper.error(res, error.message, 500);
    }
  }

  /**
   * Get locations for beneficiary signup
   * GET /api/beneficiary/auth/locations
   */
  async getLocations(req, res) {
    try {
      const { type, parent } = req.query;

      const query = { isActive: true };
      
      if (type) {
        query.type = type;
      }
      
      if (parent) {
        query.parent = parent;
      }

      const locations = await Location.find(query)
        .select('_id name code type parent')
        .sort({ name: 1 });

      return ResponseHelper.success(res, { locations }, 'Locations retrieved successfully');

    } catch (error) {
      console.error('❌ Get Locations Error:', error);
      return ResponseHelper.error(res, 'Failed to retrieve locations', 500);
    }
  }
}

module.exports = new BeneficiaryAuthController();