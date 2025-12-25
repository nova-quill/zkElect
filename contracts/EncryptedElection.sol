// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint32, externalEuint32} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title EncryptedElection
/// @notice Fully homomorphic encrypted elections with private voting choices and public reveal after the deadline.
contract EncryptedElection is ZamaEthereumConfig {
    struct Election {
        string name;
        string[] options;
        uint256 endTime;
        bool finalized;
        bool resultsPublished;
        euint32[] encryptedCounts;
        uint32[] publicResults;
    }

    euint32 private _one;
    Election[] private _elections;
    mapping(uint256 => mapping(address => bool)) private _hasVoted;

    event ElectionCreated(uint256 indexed electionId, string name, string[] options, uint256 endTime);
    event VoteCast(uint256 indexed electionId, address indexed voter);
    event ElectionFinalized(uint256 indexed electionId);
    event ResultsPublished(uint256 indexed electionId, uint32[] results);

    constructor() {
        _one = FHE.asEuint32(1);
        FHE.allowThis(_one);
    }

    /// @notice Create a new election with between 2 and 4 options.
    /// @param name Name of the election.
    /// @param options Candidate options (2-4 entries).
    /// @param endTime Timestamp when voting closes.
    /// @return electionId Identifier for the created election.
    function createElection(
        string memory name,
        string[] memory options,
        uint256 endTime
    ) external returns (uint256 electionId) {
        require(bytes(name).length > 0, "Name required");
        require(options.length >= 2 && options.length <= 4, "Options out of range");
        require(endTime > block.timestamp, "End time must be future");

        euint32[] memory counts = new euint32[](options.length);
        for (uint256 i = 0; i < options.length; i++) {
            counts[i] = FHE.asEuint32(0);
            FHE.allowThis(counts[i]);
        }

        _elections.push(
            Election({
                name: name,
                options: options,
                endTime: endTime,
                finalized: false,
                resultsPublished: false,
                encryptedCounts: counts,
                publicResults: new uint32[](0)
            })
        );

        electionId = _elections.length - 1;
        emit ElectionCreated(electionId, name, options, endTime);
    }

    /// @notice Submit an encrypted vote for a specific election.
    /// @param electionId Target election id.
    /// @param encryptedChoice Encrypted option index (0-based).
    /// @param inputProof Proof returned by the relayer for the encrypted choice.
    function vote(uint256 electionId, externalEuint32 encryptedChoice, bytes calldata inputProof) external {
        Election storage election = _getElection(electionId);
        require(block.timestamp < election.endTime, "Voting ended");
        require(!election.finalized, "Election finalized");
        require(!_hasVoted[electionId][msg.sender], "Already voted");

        euint32 choice = FHE.fromExternal(encryptedChoice, inputProof);
        euint32 optionCount = FHE.asEuint32(uint32(election.options.length));
        ebool validChoice = FHE.lt(choice, optionCount);

        for (uint256 i = 0; i < election.options.length; i++) {
            ebool matches = FHE.eq(choice, FHE.asEuint32(uint32(i)));
            ebool shouldCount = FHE.and(matches, validChoice);
            euint32 increment = FHE.select(shouldCount, _one, FHE.asEuint32(0));
            election.encryptedCounts[i] = FHE.add(election.encryptedCounts[i], increment);
            FHE.allowThis(election.encryptedCounts[i]);
        }

        _hasVoted[electionId][msg.sender] = true;
        emit VoteCast(electionId, msg.sender);
    }

    /// @notice Close voting and make tallies publicly decryptable.
    /// @param electionId Target election id.
    function finalizeElection(uint256 electionId) external {
        Election storage election = _getElection(electionId);
        require(block.timestamp >= election.endTime, "Voting still active");
        require(!election.finalized, "Already finalized");

        for (uint256 i = 0; i < election.encryptedCounts.length; i++) {
            FHE.makePubliclyDecryptable(election.encryptedCounts[i]);
        }

        election.finalized = true;
        emit ElectionFinalized(electionId);
    }

    /// @notice Persist decrypted counts on-chain after verifying KMS signatures.
    /// @param electionId Target election id.
    /// @param abiEncodedResults ABI encoded uint32[] result returned by the relayer public decrypt endpoint.
    /// @param decryptionProof Proof bundle returned by the relayer public decrypt endpoint.
    function publishResults(
        uint256 electionId,
        bytes calldata abiEncodedResults,
        bytes calldata decryptionProof
    ) external {
        Election storage election = _getElection(electionId);
        require(election.finalized, "Not finalized");
        require(!election.resultsPublished, "Results already published");

        require(
            abiEncodedResults.length == election.encryptedCounts.length * 32,
            "Unexpected result length"
        );

        bytes32[] memory handles = new bytes32[](election.encryptedCounts.length);
        for (uint256 i = 0; i < election.encryptedCounts.length; i++) {
            handles[i] = FHE.toBytes32(election.encryptedCounts[i]);
        }

        FHE.checkSignatures(handles, abiEncodedResults, decryptionProof);

        uint32[] memory decoded = _decodeCounts(abiEncodedResults, election.encryptedCounts.length);

        election.publicResults = decoded;
        election.resultsPublished = true;

        emit ResultsPublished(electionId, decoded);
    }

    /// @notice Get election metadata.
    function getElection(uint256 electionId)
        external
        view
        returns (string memory name, string[] memory options, uint256 endTime, bool finalized, bool resultsPublished)
    {
        Election storage election = _getElection(electionId);
        return (election.name, election.options, election.endTime, election.finalized, election.resultsPublished);
    }

    /// @notice Number of elections created.
    function getElectionCount() external view returns (uint256) {
        return _elections.length;
    }

    /// @notice Returns encrypted vote counts for an election.
    function getEncryptedCounts(uint256 electionId) external view returns (euint32[] memory) {
        return _getElection(electionId).encryptedCounts;
    }

    /// @notice Returns published clear results once available.
    function getPublicResults(uint256 electionId) external view returns (uint32[] memory) {
        return _getElection(electionId).publicResults;
    }

    /// @notice Check if a given voter has already cast a ballot.
    function hasUserVoted(uint256 electionId, address voter) external view returns (bool) {
        return _hasVoted[electionId][voter];
    }

    function _getElection(uint256 electionId) internal view returns (Election storage) {
        require(electionId < _elections.length, "Election does not exist");
        return _elections[electionId];
    }

    function _decodeCounts(bytes calldata abiEncodedResults, uint256 expectedLength)
        internal
        pure
        returns (uint32[] memory)
    {
        uint32[] memory decoded = new uint32[](expectedLength);
        for (uint256 i = 0; i < expectedLength; i++) {
            uint256 word;
            assembly {
                word := calldataload(add(abiEncodedResults.offset, mul(i, 0x20)))
            }
            decoded[i] = uint32(word);
        }
        return decoded;
    }
}
