const FEATURE_FLAGS = {
  teamAuth: process.env.FF_TEAM_AUTH !== 'false',
  workspace: process.env.FF_WORKSPACE !== 'false',
  github: process.env.FF_GITHUB !== 'false',
  submissions: process.env.FF_SUBMISSIONS !== 'false',
  monitoring: process.env.FF_MONITORING !== 'false',
  evaluation: process.env.FF_EVALUATION !== 'false'
};

function isFeatureEnabled(name) {
  return FEATURE_FLAGS[name] !== false;
}

function requireFeature(name) {
  return (req, res, next) => {
    if (!isFeatureEnabled(name)) {
      return res.status(503).json({
        error: `Module '${name}' is currently disabled by feature flag.`,
        code: 'FEATURE_DISABLED'
      });
    }
    next();
  };
}

module.exports = { FEATURE_FLAGS, isFeatureEnabled, requireFeature };
