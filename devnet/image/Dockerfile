# Credwyn devnet image = me-hub's private-network image + a one-time bootstrap (issue #10):
# an EXPERIENCE_REGION validator, so KYC approval works, and fixed-deposit terms for the savings boost.
# devnet/setup.sh builds it on the VPS in a few seconds (it only adds two scripts to the base image).
ARG BASE_IMAGE=ghcr.io/phoenix-2203/credwyn-devnet:d5d0e10
FROM ${BASE_IMAGE}
COPY bootstrap.sh start.sh /credwyn/
RUN chmod +x /credwyn/*.sh
ENTRYPOINT ["/credwyn/start.sh"]
