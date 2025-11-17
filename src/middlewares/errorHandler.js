const errorHandler = (err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status || 500;
    const message = err.message || 'Internal error.';
    console.error('[API] Error:', {
        method: req.method,
        url: req.originalUrl,
        status,
        message,
    });
    return res.status(status).json({ status: 'error', message });
};

module.exports = {
    errorHandler,
};
